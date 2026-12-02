import { test } from 'node:test';
import { equal, ok } from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { robotsTxt, headersFile, sitemapXml, lskSiteFiles } from '../template/integrations/site-files.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('headersFile sends noindex on a demo and never on a real site', () => {
  equal(headersFile({ demo: true }), '/*\n  X-Robots-Tag: noindex\n');
  ok(!/X-Robots-Tag/i.test(headersFile({ demo: false, url: 'https://joes.com' })));
});

test('robotsTxt never disallows, and points at the sitemap only on a real site', () => {
  equal(robotsTxt({ demo: true }), 'User-agent: *\nAllow: /\n');
  ok(!/Disallow/.test(robotsTxt({ demo: true })));
  const prod = robotsTxt({ demo: false, url: 'https://joes.com/' });
  ok(!/Disallow/.test(prod));
  ok(prod.startsWith('User-agent: *\nAllow: /\n'));
  ok(prod.includes('Sitemap: https://joes.com/sitemap.xml\n'), prod);
});

test('sitemapXml lists every page under the site url', () => {
  const xml = sitemapXml({ url: 'https://joes.com' }, ['/', '/about/']);
  ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  ok(xml.includes('<loc>https://joes.com/</loc>'), xml);
  ok(xml.includes('<loc>https://joes.com/about/</loc>'), xml);
  ok(sitemapXml({ url: 'https://joes.com/' }, ['/a&b/']).includes('<loc>https://joes.com/a&amp;b/</loc>'));
});

/** Runs the integration's build:done hook against a temp dist folder and returns that folder. */
async function buildDone(site, pages) {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  const hook = lskSiteFiles(site).hooks['astro:build:done'];
  await hook({ dir: pathToFileURL(dir + '/'), pages });
  return dir;
}

test('the integration writes demo files: noindex header, robots, build id, no sitemap', async () => {
  const dir = await buildDone({ demo: true, url: '' }, [{ pathname: '' }]);
  try {
    equal(await readFile(join(dir, '_headers'), 'utf8'), '/*\n  X-Robots-Tag: noindex\n');
    equal(await readFile(join(dir, 'robots.txt'), 'utf8'), 'User-agent: *\nAllow: /\n');
    ok(UUID.test(await readFile(join(dir, 'lsk-build.txt'), 'utf8')));
    ok(!existsSync(join(dir, 'sitemap.xml')));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the integration writes a sitemap of the built pages on a real site, without the 404 page', async () => {
  const dir = await buildDone({ demo: false, url: 'https://joes.com' }, [{ pathname: '' }, { pathname: 'about/' }, { pathname: '404' }]);
  try {
    const xml = await readFile(join(dir, 'sitemap.xml'), 'utf8');
    ok(xml.includes('<loc>https://joes.com/</loc>'), xml);
    ok(xml.includes('<loc>https://joes.com/about/</loc>'), xml);
    ok(!xml.includes('404'), xml);
    ok(!/X-Robots-Tag/.test(await readFile(join(dir, '_headers'), 'utf8')));
    ok((await readFile(join(dir, 'robots.txt'), 'utf8')).includes('Sitemap: https://joes.com/sitemap.xml'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('each build writes a new build id', async () => {
  const a = await buildDone({ demo: true }, [{ pathname: '' }]);
  try {
    const first = await readFile(join(a, 'lsk-build.txt'), 'utf8');
    await lskSiteFiles({ demo: true }).hooks['astro:build:done']({ dir: pathToFileURL(a + '/'), pages: [{ pathname: '' }] });
    const second = await readFile(join(a, 'lsk-build.txt'), 'utf8');
    ok(UUID.test(second));
    ok(first !== second);
  } finally {
    await rm(a, { recursive: true, force: true });
  }
});

test('a demo build removes a sitemap left from an earlier real-site build', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    await writeFile(join(dir, 'sitemap.xml'), '<urlset></urlset>');
    await lskSiteFiles({ demo: true }).hooks['astro:build:done']({ dir: pathToFileURL(dir + '/'), pages: [{ pathname: '' }] });
    ok(!existsSync(join(dir, 'sitemap.xml')));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
