#!/usr/bin/env node
// Usage: node scripts/get-scraper.mjs
// Downloads the pinned Google Maps scraper into workspace/bin, checks it, and does nothing if it is already there.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { BIN_DIR, scraperPath } from './lib/paths.mjs';
import { fail } from './lib/run.mjs';

export const SCRAPER_VERSION = '1.30.1';
export const ASSET = `google_maps_scraper-${SCRAPER_VERSION}-windows-amd64.exe`;
// Pinned from the checksums.txt published with the upstream release.
export const SHA256 = '6d99f69cb8d38a35cba7addd5b791fd16585d938ffb8f4fe44c1ec79feb3e773';
const DOWNLOAD_URL = `https://github.com/gosom/google-maps-scraper/releases/download/v${SCRAPER_VERSION}/${ASSET}`;

/** Any CPU is fine: on ARM, Windows runs the x64 build through emulation. */
export function assertWindows(platform = process.platform) {
  if (platform !== 'win32') throw new Error('This kit runs on Windows only.');
}

export async function sha256File(path) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/** True when the file exists and its hash is the expected one. */
export async function installedOk(path, expected) {
  if (!existsSync(path)) return false;
  try {
    return (await sha256File(path)) === expected;
  } catch {
    return false;
  }
}

function removeIfThere(path) {
  try {
    unlinkSync(path);
  } catch {
    // Nothing to remove, or it cannot be removed; either way there is nothing more to do here.
  }
}

/** Streams a URL into a file. Throws on no network, a non-200 status, or a cut-off stream; a partial file is removed. */
export async function downloadTo(url, dest, fetchFn = fetch) {
  try {
    const res = await fetchFn(url, { redirect: 'follow' });
    if (res.status !== 200 || !res.body) throw new Error(`The download server answered ${res.status}.`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
  } catch (err) {
    removeIfThere(dest);
    throw err;
  }
}

async function main() {
  try {
    assertWindows();
  } catch (err) {
    return fail(err.message, 'Use a Windows computer for this kit.');
  }
  const dest = scraperPath();
  if (await installedOk(dest, SHA256)) {
    console.log(`✓ Map scraper ${SCRAPER_VERSION} already installed`);
    return;
  }

  const part = `${dest}.part`;
  mkdirSync(BIN_DIR, { recursive: true });
  removeIfThere(part);
  try {
    await downloadTo(DOWNLOAD_URL, part);
  } catch {
    return fail('The map scraper download did not finish.', 'Check your internet connection, then run /setup again.');
  }
  if ((await sha256File(part)) !== SHA256) {
    removeIfThere(part);
    return fail('The map scraper download was damaged.', 'Run /setup again. If it happens twice, tell your partner.');
  }
  renameSync(part, dest);
  console.log(`✓ Map scraper ${SCRAPER_VERSION} installed`);
}

// Run only when this file is executed directly, so tests can import it.
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    await main();
  } catch {
    fail('The map scraper could not be installed.', 'Close any running map scraper, then run /setup again.');
  }
}
