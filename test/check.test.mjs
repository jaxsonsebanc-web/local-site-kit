import { test } from 'node:test';
import { equal, deepEqual, ok } from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, copyFile } from 'node:fs/promises';
import { symlinkSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  findPlaceholders,
  telLinks,
  telMatches,
  imagesMissingAlt,
  runChecks,
} from '../template/scripts/check.mjs';

const checkMjs = resolve(import.meta.dirname, '../template/scripts/check.mjs');

const DEMO_HTML =
  '<!doctype html><html><head><title>Sample Lawn Care</title>' +
  '<meta name="robots" content="noindex, nofollow"></head>' +
  '<body><a href="tel:+15555550100">Call (555) 555-0100</a></body></html>';

const PROD_HTML =
  '<!doctype html><html><head><title>Sample Lawn Care</title>' +
  '<link rel="canonical" href="https://example-test.com/"></head>' +
  '<body><a href="tel:+15555550100">Call (555) 555-0100</a></body></html>';

const DEMO_SITE = { sample: true, demo: true, name: 'Sample Lawn Care', phone: '(555) 555-0100', url: '', form: { endpoint: '' } };
const PROD_SITE = { ...DEMO_SITE, demo: false, url: 'https://example-test.com', form: { endpoint: 'https://formspree.io/f/test' } };

const DEMO_FILES = {
  'index.html': DEMO_HTML,
  '_headers': '/*\n  X-Robots-Tag: noindex\n',
  'robots.txt': 'User-agent: *\nAllow: /\n',
};
const PROD_FILES = {
  'index.html': PROD_HTML,
  '_headers': '/*\n  X-Content-Type-Options: nosniff\n',
  'robots.txt': 'User-agent: *\nAllow: /\nSitemap: https://example-test.com/sitemap.xml\n',
  'sitemap.xml': '<?xml version="1.0" encoding="UTF-8"?><urlset><url><loc>https://example-test.com/</loc></url></urlset>',
};

/** Writes a temp dist folder from {relativePath: content}, runs fn(distDir), then removes it. */
async function withDist(files, fn) {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const dist = join(dir, 'dist');
    await mkdir(dist);
    for (const [name, content] of Object.entries(files)) {
      await mkdir(join(dist, name, '..'), { recursive: true });
      await writeFile(join(dist, name), content);
    }
    return await fn(dist, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const check = (files, site) => withDist(files, (distDir) => runChecks({ distDir, site }));

test('findPlaceholders flags lorem ipsum and leftover markers', () => {
  ok(findPlaceholders('<p>Lorem ipsum</p>').length > 0);
  for (const html of ['<p>TODO: hours</p>', '<p>Hours TBD</p>', '<p>FIXME</p>', '<h1>Your Business</h1>',
    '<p>Call [PHONE NUMBER]</p>', '<p>Placeholder text</p>', '<a href="https://example.com/">x</a>',
    '<img src="a.jpg" alt="lorem">']) {
    ok(findPlaceholders(html).length > 0, html);
  }
});

test('findPlaceholders passes clean html, form placeholder attributes and the test URL', () => {
  deepEqual(findPlaceholders('<h1>Sample Lawn Care</h1><p>Mowing in Delphi.</p>'), []);
  deepEqual(findPlaceholders('<input name="name" placeholder="Name"><textarea placeholder="How can we help?"></textarea>'), []);
  deepEqual(findPlaceholders('<link rel="canonical" href="https://example-test.com/"><p>example-test.com</p>'), []);
  deepEqual(findPlaceholders('<style>::placeholder{opacity:1}</style><script>const TODO = 1;</script><p>Hi</p>'), []);
});

test('telLinks lists every tel: href', () => {
  deepEqual(telLinks('<a href="tel:+15555550100">a</a><a href="/x">b</a><a href=\'tel:5550199\'>c</a>'), ['tel:+15555550100', 'tel:5550199']);
});

test('telMatches compares the digits with site.json phone', () => {
  ok(telMatches('tel:+17655550100', '(765) 555-0100'));
  ok(telMatches('tel:765-555-0100', '(765) 555-0100'));
  ok(!telMatches('tel:5550199', '(765) 555-0100'));
  ok(!telMatches('tel:+17655550199', '(765) 555-0100'));
  ok(!telMatches('tel:', ''));
});

test('imagesMissingAlt allows an empty alt only on decorative images', () => {
  equal(imagesMissingAlt('<img src=a.jpg><img src=b.jpg alt="">').length, 2);
  equal(imagesMissingAlt('<img alt="" aria-hidden="true">').length, 0);
  equal(imagesMissingAlt('<img src="c.jpg" alt="" role="presentation">').length, 0);
  equal(imagesMissingAlt('<img src="d.jpg" alt="A mowed lawn">').length, 0);
});

test('demo: noindex meta, noindex header and a robots.txt without Disallow pass', async () => {
  const r = await check(DEMO_FILES, DEMO_SITE);
  deepEqual(r.failures, []);
  equal(r.ok, true);
});

test('demo: a missing _headers fails', async () => {
  const { _headers, ...files } = DEMO_FILES;
  const r = await check(files, DEMO_SITE);
  equal(r.ok, false);
  ok(r.failures.includes('Demo must send X-Robots-Tag: noindex (_headers)'), r.failures.join('\n'));
});

test('demo: a missing noindex meta fails', async () => {
  const r = await check({ ...DEMO_FILES, 'index.html': PROD_HTML }, DEMO_SITE);
  equal(r.ok, false);
  ok(r.failures.some((f) => /noindex/.test(f) && /index\.html/.test(f)), r.failures.join('\n'));
});

test('demo: robots.txt with Disallow fails', async () => {
  const r = await check({ ...DEMO_FILES, 'robots.txt': 'User-agent: *\nDisallow: /\n' }, DEMO_SITE);
  equal(r.ok, false);
  ok(r.failures.some((f) => /Disallow/.test(f)), r.failures.join('\n'));
});

test('production: a complete build passes', async () => {
  const r = await check(PROD_FILES, PROD_SITE);
  deepEqual(r.failures, []);
  equal(r.ok, true);
});

test('production: a noindex meta left on fails', async () => {
  const r = await check({ ...PROD_FILES, 'index.html': PROD_HTML.replace('</head>', '<meta name="robots" content="noindex, nofollow"></head>') }, PROD_SITE);
  equal(r.ok, false);
  ok(r.failures.some((f) => /noindex/i.test(f) && /index\.html/.test(f)), r.failures.join('\n'));
});

test('production: a noindex header left on fails', async () => {
  const r = await check({ ...PROD_FILES, '_headers': '/*\n  X-Robots-Tag: noindex\n' }, PROD_SITE);
  equal(r.ok, false);
  ok(r.failures.some((f) => /X-Robots-Tag/.test(f)), r.failures.join('\n'));
});

test('production: no sitemap.xml fails', async () => {
  const { 'sitemap.xml': _s, ...files } = PROD_FILES;
  const r = await check(files, PROD_SITE);
  equal(r.ok, false);
  ok(r.failures.some((f) => /sitemap\.xml/.test(f)), r.failures.join('\n'));
});

test('production: no canonical link fails', async () => {
  const r = await check({ ...PROD_FILES, 'index.html': DEMO_HTML.replace(/<meta name="robots"[^>]*>/, '') }, PROD_SITE);
  equal(r.ok, false);
  ok(r.failures.some((f) => /canonical/.test(f)), r.failures.join('\n'));
});

test('production: an empty url fails', async () => {
  const r = await check(PROD_FILES, { ...PROD_SITE, url: '' });
  equal(r.ok, false);
  ok(r.failures.includes('site.json "url" must be set before launch'), r.failures.join('\n'));
});

test('production: a url that is not https, or not a valid address, fails', async () => {
  for (const url of ['http://joes.com', 'https://joes lawn.com']) {
    const r = await check(PROD_FILES, { ...PROD_SITE, url });
    equal(r.ok, false, url);
    ok(r.failures.includes('site.json "url" must be a full address that starts with https://'), `${url}: ${r.failures.join('\n')}`);
  }
});

test('production: no form endpoint is a warning, not a failure', async () => {
  const r = await check(PROD_FILES, { ...PROD_SITE, form: { endpoint: '' } });
  equal(r.ok, true);
  ok(r.warnings.some((w) => /form/.test(w)), r.warnings.join('\n'));
});

test('a starter section fails on a real site and passes on the sample', async () => {
  const html = DEMO_HTML.replace('<body>', '<body><section id="services" data-starter><h2>Services</h2></section>');
  const real = await check({ ...DEMO_FILES, 'index.html': html }, { ...DEMO_SITE, sample: false });
  equal(real.ok, false);
  ok(real.failures.includes('Starter section left in: services'), real.failures.join('\n'));
  const sample = await check({ ...DEMO_FILES, 'index.html': html }, DEMO_SITE);
  deepEqual(sample.failures, []);
});

test('a blank name or phone fails', async () => {
  for (const site of [{ ...DEMO_SITE, name: '' }, { ...DEMO_SITE, phone: '' }]) {
    const r = await check(DEMO_FILES, site);
    equal(r.ok, false);
    ok(r.failures.includes('site.json needs the business name and phone'), r.failures.join('\n'));
  }
});

test('a phone that is not a full 10-digit number fails in plain words', async () => {
  // telHref gives '' for such a phone, so the build has no tel: link at all.
  const html = DEMO_HTML.replace(/<a href="tel:[^<]*<\/a>/, '');
  const r = await check({ ...DEMO_FILES, 'index.html': html }, { ...DEMO_SITE, phone: '555-0100' });
  equal(r.ok, false);
  ok(r.failures.includes('site.json phone must be a full 10-digit number'), r.failures.join('\n'));
});

test('a tel: link that does not match site.json fails, and so does no tel: link', async () => {
  const wrong = await check({ ...DEMO_FILES, 'index.html': DEMO_HTML.replace('tel:+15555550100', 'tel:+15555550199') }, DEMO_SITE);
  equal(wrong.ok, false);
  ok(wrong.failures.some((f) => f.includes('tel:+15555550199')), wrong.failures.join('\n'));
  const none = await check({ ...DEMO_FILES, 'index.html': DEMO_HTML.replace(/<a href="tel:[^<]*<\/a>/, '') }, DEMO_SITE);
  equal(none.ok, false);
  ok(none.failures.some((f) => /tap-to-call/.test(f)), none.failures.join('\n'));
});

test('placeholder text and images without alt fail', async () => {
  const html = DEMO_HTML.replace('<body>', '<body><p>Lorem ipsum</p><img src="/a.jpg">');
  const r = await check({ ...DEMO_FILES, 'index.html': html }, DEMO_SITE);
  equal(r.ok, false);
  ok(r.failures.some((f) => /Placeholder/i.test(f)), r.failures.join('\n'));
  ok(r.failures.some((f) => /alt/.test(f) && f.includes('/a.jpg')), r.failures.join('\n'));
});

test('weight: a 700 KB file fails the 600 KB per-file cap', async () => {
  const r = await check({ ...DEMO_FILES, '_astro/big.jpg': Buffer.alloc(700 * 1024) }, DEMO_SITE);
  equal(r.ok, false);
  ok(r.failures.some((f) => f.includes('_astro/big.jpg') && /600 KB/.test(f)), r.failures.join('\n'));
});

test('weight: 4.5 MB in total fails the 4 MB cap', async () => {
  const files = { ...DEMO_FILES };
  for (let i = 1; i <= 9; i++) files[`_astro/photo-${i}.jpg`] = Buffer.alloc(512 * 1024);
  const r = await check(files, DEMO_SITE);
  equal(r.ok, false);
  ok(r.failures.some((f) => /4 MB/.test(f)), r.failures.join('\n'));
  ok(!r.failures.some((f) => /600 KB/.test(f)), r.failures.join('\n'));
});

test('a missing build fails in plain words', async () => {
  const r = await withDist({}, (distDir) => runChecks({ distDir: join(distDir, 'nope'), site: DEMO_SITE }));
  equal(r.ok, false);
  ok(r.failures.some((f) => /index\.html/.test(f)), r.failures.join('\n'));
});

test('the check CLI runs with no node_modules and reports pass and fail', async () => {
  await withDist(DEMO_FILES, async (_dist, dir) => {
    await mkdir(join(dir, 'scripts'));
    await copyFile(checkMjs, join(dir, 'scripts', 'check.mjs'));
    await writeFile(join(dir, 'site.json'), JSON.stringify(DEMO_SITE));
    const pass = spawnSync(process.execPath, [join(dir, 'scripts', 'check.mjs')], { encoding: 'utf8' });
    equal(pass.status, 0, pass.stderr);
    equal(pass.stdout.trim(), '✓ All checks passed (demo mode)');

    await writeFile(join(dir, 'site.json'), JSON.stringify({ ...DEMO_SITE, phone: '' }));
    const fail = spawnSync(process.execPath, [join(dir, 'scripts', 'check.mjs')], { encoding: 'utf8' });
    equal(fail.status, 1);
    ok(fail.stderr.includes('✖ site.json needs the business name and phone'), fail.stderr);
    ok(/^→ /m.test(fail.stderr), fail.stderr);
    ok(!/\n\s+at /.test(fail.stderr), 'no stack trace');
  });
});

test('the check CLI still runs when started through a junction', async () => {
  const { _headers, ...failing } = DEMO_FILES;
  await withDist(failing, async (dist, dir) => {
    await mkdir(join(dir, 'scripts'));
    await copyFile(checkMjs, join(dir, 'scripts', 'check.mjs'));
    await writeFile(join(dir, 'site.json'), JSON.stringify({ ...DEMO_SITE, phone: '' }));
    const holder = await mkdtemp(join(tmpdir(), 'lsk tést-'));
    const link = join(holder, 'site');
    try {
      symlinkSync(dir, link, 'junction');
      const viaLink = join(link, 'scripts', 'check.mjs');

      const fail = spawnSync(process.execPath, [viaLink], { encoding: 'utf8' });
      equal(fail.status, 1, `exit ${fail.status}, stdout ${JSON.stringify(fail.stdout)}, stderr ${JSON.stringify(fail.stderr)}`);
      ok(fail.stderr.includes('✖ site.json needs the business name and phone'), fail.stderr);
      ok(fail.stderr.includes('✖ Demo must send X-Robots-Tag: noindex (_headers)'), fail.stderr);
      ok(/^→ /m.test(fail.stderr), fail.stderr);

      await writeFile(join(dist, '_headers'), _headers);
      await writeFile(join(dir, 'site.json'), JSON.stringify(DEMO_SITE));
      const pass = spawnSync(process.execPath, [viaLink], { encoding: 'utf8' });
      equal(pass.status, 0, pass.stderr);
      equal(pass.stdout.trim(), '✓ All checks passed (demo mode)');
    } finally {
      // Remove the junction itself first, so cleanup never reaches through it.
      try {
        unlinkSync(link);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      await rm(holder, { recursive: true, force: true });
    }
  });
});
