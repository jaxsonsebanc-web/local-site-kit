// Writes the files a static host reads next to the pages: robots.txt, _headers,
// sitemap.xml (real site only) and lsk-build.txt (a fresh id per build, so a deploy can be proven).
// Pure Node on purpose: the kit's tests import this file with no node_modules installed.
import { randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';

const baseUrl = (site) => String(site.url ?? '').replace(/\/+$/, '');

const escapeXml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** robots.txt never blocks crawlers: a demo is kept out of search by noindex, which crawlers must be allowed to read. */
export function robotsTxt(site) {
  let txt = 'User-agent: *\nAllow: /\n';
  if (!site.demo && baseUrl(site)) txt += `Sitemap: ${baseUrl(site)}/sitemap.xml\n`;
  return txt;
}

/** Cloudflare Pages _headers. A demo sends noindex on every response; a real site never does. */
export function headersFile(site) {
  if (site.demo) return '/*\n  X-Robots-Tag: noindex\n';
  return '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n';
}

/** pathnames start with "/", e.g. ["/", "/about/"]. */
export function sitemapXml(site, pathnames) {
  const urls = pathnames.map((p) => `  <url><loc>${escapeXml(baseUrl(site) + p)}</loc></url>\n`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`;
}

/** Astro gives pathnames like "" (home), "about/" and "404"; the sitemap wants "/", "/about/" and no 404. */
function sitemapPaths(pages) {
  return pages
    .map((p) => '/' + p.pathname.replace(/^\/+/, ''))
    .filter((p) => !/^\/404\/?$/.test(p))
    .sort();
}

/** The Astro integration. `site` is the parsed site.json. */
export function lskSiteFiles(site) {
  return {
    name: 'lsk-site-files',
    hooks: {
      'astro:build:done': async ({ dir, pages }) => {
        await writeFile(new URL('robots.txt', dir), robotsTxt(site));
        await writeFile(new URL('_headers', dir), headersFile(site));
        const sitemap = new URL('sitemap.xml', dir);
        // A sitemap needs the real address; without one, the check asks for "url" instead.
        if (site.demo || !baseUrl(site)) {
          await unlink(sitemap).catch((e) => {
            if (e.code !== 'ENOENT') throw e;
          });
        } else {
          await writeFile(sitemap, sitemapXml(site, sitemapPaths(pages)));
        }
        await writeFile(new URL('lsk-build.txt', dir), randomUUID());
      },
    },
  };
}
