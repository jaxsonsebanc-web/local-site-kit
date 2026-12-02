#!/usr/bin/env node
// Usage: node scripts/screenshot.mjs <slug> [--open]
// Takes a full-page picture of the built site at desktop (1440) and phone (390) width,
// into workspace/sites/<slug>/shots/<date>-<time>-<width>.png. Build it first with check-site.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fail, openFile } from './lib/run.mjs';
import { serveDir } from './lib/serve.mjs';
import { requireSite, shotStamp } from './lib/sites.mjs';

const USAGE = 'Run it like: node scripts/screenshot.mjs bobs-lawn-care --open';
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];

/** Scrolls to the bottom in 600 px steps so lazy images load, then back to the top. */
async function scrollThrough(page) {
  await page.evaluate(async () => {
    const pause = (ms) => new Promise((done) => setTimeout(done, ms));
    for (let y = 0; y < document.documentElement.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await pause(150);
    }
    window.scrollTo(0, 0);
  });
}

async function main() {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({ options: { open: { type: 'boolean' } }, allowPositionals: true }));
    if (positionals.length !== 1) throw new Error('one name');
  } catch {
    return fail('I did not understand what you gave me.', USAGE);
  }
  const slug = positionals[0];
  const dir = requireSite(slug);
  const dist = join(dir, 'dist');
  if (!existsSync(join(dist, 'index.html'))) {
    return fail('This site has not been built yet.', `Run node scripts/check-site.mjs ${slug} first.`);
  }

  const { chromium } = await import('playwright');
  let browser;
  try {
    browser = await chromium.launch();
  } catch {
    return fail('The browser used for screenshots is not installed.', 'Run /setup again; it installs it.');
  }
  const paths = await takeShots({ browser, dist, shotsDir: join(dir, 'shots'), stamp: shotStamp() });
  for (const p of paths) console.log(`✓ Screenshot: ${p}`);
  if (values.open) for (const p of paths) await openFile(p);
}

/**
 * Serves dist, takes one full-page picture per size into shotsDir, and closes the browser and the server when done.
 * Resolves to the picture paths. serve is swappable so tests can make it fail.
 */
export async function takeShots({ browser, dist, shotsDir, stamp, serve = serveDir }) {
  let server = null;
  const paths = [];
  try {
    // Inside the try, so a server that fails to start still closes the browser.
    server = await serve(dist);
    await mkdir(shotsDir, { recursive: true });
    for (const { width, height } of SIZES) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(`${server.url}/`, { waitUntil: 'load' });
      await scrollThrough(page);
      await page.waitForTimeout(500);
      const path = join(shotsDir, `${stamp}-${width}.png`);
      await page.screenshot({ path, fullPage: true });
      await page.close();
      paths.push(path);
    }
  } finally {
    try {
      await browser.close();
    } finally {
      await server?.close();
    }
  }
  return paths;
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    fail('Something went wrong while taking the screenshots.', USAGE);
  }
}
