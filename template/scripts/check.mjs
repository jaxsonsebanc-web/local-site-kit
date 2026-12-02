// `npm run check` builds the site, then runs this over dist/ against site.json.
// Pure Node on purpose: the kit's tests import this file with no node_modules installed.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE_CAP_KB = 600;
const TOTAL_CAP_MB = 4;

const PLACEHOLDER_PATTERNS = [
  /\blorem\b/gi,
  /\bipsum\b/gi,
  /\bTODO\b/g,
  /\bTBD\b/g,
  /\bFIXME\b/g,
  /\bplaceholders?\b/gi,
  /\byour business\b/gi,
  /\bexample\.com\b/gi,
  /\[[A-Z][A-Z0-9 _'&-]*[A-Z0-9]\]/g, // [BUSINESS NAME], [PHONE]
];

// Attribute values a visitor can see or follow. Attribute *names* are never scanned,
// so a form field's placeholder="Name" is fine while placeholder="Your business" is not.
const SCANNED_ATTRS = new Set(['alt', 'title', 'aria-label', 'content', 'href', 'placeholder', 'value']);

/** Removes comments, scripts and styles, so only markup and visible text are scanned. */
function stripCode(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '');
}

function parseAttrs(tag) {
  const attrs = {};
  const body = tag.replace(/^<[^\s>/]+/, '').replace(/\/?>$/, '');
  for (const m of body.matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return attrs;
}

/** Attributes of every <name …> tag (or every tag when name is omitted), scripts and styles excluded. */
function tags(html, name = '[a-zA-Z][a-zA-Z0-9-]*') {
  return [...stripCode(html).matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => parseAttrs(m[0]));
}

function decodeEntities(s) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
    if (e[0] !== '#') return named[e.toLowerCase()] ?? all;
    const cp = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return cp <= 0x10ffff ? String.fromCodePoint(cp) : all;
  });
}

/** Returns the placeholder words found in the page's visible text and visible attribute values. */
export function findPlaceholders(html) {
  const values = tags(html).flatMap((a) => Object.entries(a).filter(([k]) => SCANNED_ATTRS.has(k)).map(([, v]) => v));
  const text = decodeEntities([stripCode(html).replace(/<[^>]*>/g, ' '), ...values].join('\n'));
  const found = new Set();
  for (const re of PLACEHOLDER_PATTERNS) for (const m of text.matchAll(re)) found.add(m[0]);
  return [...found];
}

/** Every tel: href in the page. */
export function telLinks(html) {
  return tags(html)
    .map((a) => a.href)
    .filter((href) => href !== undefined && /^tel:/i.test(href.trim()))
    .map((href) => href.trim());
}

/** 10 digits with a leading country code 1 dropped, or null. */
function phoneDigits(s) {
  let d = String(s ?? '').replace(/%[0-9a-f]{2}/gi, '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  return d.length === 10 ? d : null;
}

/** True when a tel: href dials the same number as site.json's phone. */
export function telMatches(href, phone) {
  if (!/^tel:/i.test(href)) return false;
  const a = phoneDigits(href.slice(4));
  return a !== null && a === phoneDigits(phone);
}

/** The src of each image with no alt text. An empty alt is fine only on a decorative image. */
export function imagesMissingAlt(html) {
  return tags(html, 'img')
    .filter((a) => {
      if (a.alt === undefined) return true;
      if (a.alt.trim() !== '') return false;
      return !(a['aria-hidden'] === 'true' || a.role === 'presentation');
    })
    .map((a) => a.src || '(no src)');
}

const hasNoindexMeta = (html) =>
  tags(html, 'meta').some((a) => (a.name ?? '').toLowerCase() === 'robots' && /noindex/i.test(a.content ?? ''));

const hasCanonical = (html) =>
  tags(html, 'link').some((a) => (a.rel ?? '').toLowerCase().split(/\s+/).includes('canonical') && (a.href ?? '').trim() !== '');

/** Every file under dir, as forward-slash paths relative to it. */
function listFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => relative(dir, join(d.parentPath, d.name)).split(sep).join('/'))
    .sort();
}

/** Checks a built dist/ folder against site.json. Returns {ok, failures, warnings}. */
export function runChecks({ distDir, site }) {
  const failures = [];
  const warnings = [];
  const fail = (msg) => {
    if (!failures.includes(msg)) failures.push(msg);
  };
  const read = (name) => (existsSync(join(distDir, name)) ? readFileSync(join(distDir, name), 'utf8') : null);

  const phoneSet = String(site.phone ?? '').trim() !== '';
  if (String(site.name ?? '').trim() === '' || !phoneSet) fail('site.json needs the business name and phone');
  // Without 10 digits the pages get no tel: link, so the call buttons and Contact section vanish.
  if (phoneSet && phoneDigits(site.phone) === null) fail('site.json phone must be a full 10-digit number');

  if (!existsSync(join(distDir, 'index.html'))) {
    fail('The build has no index.html, so the site did not build.');
    return { ok: false, failures, warnings };
  }

  const files = listFiles(distDir);
  let telCount = 0;
  for (const page of files.filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(join(distDir, page), 'utf8');

    const words = findPlaceholders(html);
    if (words.length) fail(`Placeholder text on ${page}: ${words.join(', ')}`);

    for (const src of imagesMissingAlt(html)) fail(`Image without alt text on ${page}: ${src}`);

    if (phoneSet) {
      for (const href of telLinks(html)) {
        telCount++;
        if (!telMatches(href, site.phone)) fail(`Phone link ${href} on ${page} does not match site.json phone ${site.phone}`);
      }
    }

    if (!site.sample) {
      for (const a of tags(html).filter((t) => 'data-starter' in t)) fail(`Starter section left in: ${a.id || '(no id)'}`);
    }

    if (site.demo && !hasNoindexMeta(html)) fail(`Demo page is missing <meta name="robots" content="noindex, nofollow">: ${page}`);
    if (!site.demo && hasNoindexMeta(html)) fail(`Noindex is still on ${page}, but site.json says "demo": false`);
    if (!site.demo && page !== '404.html' && !hasCanonical(html)) fail(`${page} has no canonical link`);
  }
  if (phoneSet && telCount === 0) fail('No tap-to-call (tel:) link on any page');

  const headers = read('_headers') ?? '';
  if (site.demo && !/X-Robots-Tag:\s*noindex/i.test(headers)) fail('Demo must send X-Robots-Tag: noindex (_headers)');
  if (!site.demo && /X-Robots-Tag/i.test(headers)) fail('X-Robots-Tag is still in _headers, but site.json says "demo": false');

  const robots = read('robots.txt');
  if (robots === null) fail('robots.txt is missing');
  else if (/Disallow/i.test(robots)) fail('robots.txt must never contain Disallow (search engines must be able to read the noindex)');

  if (!site.demo) {
    const url = String(site.url ?? '').trim();
    // URL.canParse, as the build uses: an address it can't parse gets no canonical link or Astro `site`.
    if (url === '') fail('site.json "url" must be set before launch');
    else if (!/^https:\/\//i.test(url) || !URL.canParse(url)) fail('site.json "url" must be a full address that starts with https://');
    else if (read('sitemap.xml') === null) fail('sitemap.xml is missing');
    if (String(site.form?.endpoint ?? '').trim() === '') {
      warnings.push('The contact form is off: set "form.endpoint" in site.json to turn it on');
    }
  }

  let total = 0;
  for (const f of files) {
    const bytes = statSync(join(distDir, f)).size;
    total += bytes;
    if (bytes > FILE_CAP_KB * 1024) fail(`${f} is ${Math.round(bytes / 1024)} KB; the cap is ${FILE_CAP_KB} KB per file`);
  }
  if (total > TOTAL_CAP_MB * 1024 * 1024) {
    fail(`The site is ${(total / 1024 / 1024).toFixed(1)} MB in total; the cap is ${TOTAL_CAP_MB} MB`);
  }

  return { ok: failures.length === 0, failures, warnings };
}

function main() {
  const root = new URL('../', import.meta.url);
  let site;
  try {
    site = JSON.parse(readFileSync(new URL('site.json', root), 'utf8'));
  } catch (e) {
    console.error(`✖ site.json could not be read: ${e.message}`);
    console.error('→ Fix site.json (it must be valid JSON), then run: npm run check');
    process.exitCode = 1;
    return;
  }
  const { ok, failures, warnings } = runChecks({ distDir: fileURLToPath(new URL('dist/', root)), site });
  for (const w of warnings) console.log(`! ${w}`);
  if (ok) {
    console.log(`✓ All checks passed (${site.demo ? 'demo' : 'production'} mode)`);
    return;
  }
  for (const f of failures) console.error(`✖ ${f}`);
  console.error('→ Fix these, then run: npm run check');
  process.exitCode = 1;
}

// Run only when this file is executed directly (also through a junction or subst drive), so tests can import it.
if (import.meta.main) {
  try {
    main();
  } catch (e) {
    console.error(`✖ The check could not run: ${e.message}`);
    console.error('→ Run npm run check again; if it fails the same way, show this message to your partner.');
    process.exitCode = 1;
  }
}
