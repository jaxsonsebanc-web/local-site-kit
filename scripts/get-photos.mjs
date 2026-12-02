#!/usr/bin/env node
// Usage: node scripts/get-photos.mjs <slug> <photo address>...
// Downloads each photo (jpeg, png or webp, up to 10 MB) into the site's src/assets/photos/ as photo-<n>.<ext>,
// and notes where it came from in photos.json. Fill in each photo's "alt" there afterwards.
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fail } from './lib/run.mjs';
import { nextPhotoNumber, photoExtension, requireSite } from './lib/sites.mjs';

const USAGE = 'Run it like: node scripts/get-photos.mjs bobs-lawn-care https://example.invalid/photo.jpg';
const MAX_BYTES = 10 * 1024 * 1024;

/** The photo's bytes and file extension, or {skip: <why>}. The size is checked on the bytes actually received. */
async function download(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { skip: 'not a web address' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { skip: 'not a web address' };
  let res;
  try {
    res = await fetch(parsed, { redirect: 'follow', signal: AbortSignal.timeout(30_000) });
  } catch {
    return { skip: 'could not be reached' };
  }
  if (!res.ok) return { skip: `the site answered ${res.status}` };
  const ext = photoExtension(res.headers.get('content-type'));
  if (!ext) {
    await res.body?.cancel();
    return { skip: 'not a photo (it must be a jpeg, png or webp picture)' };
  }
  const tooBig = { skip: 'bigger than 10 MB' };
  if (Number(res.headers.get('content-length')) > MAX_BYTES) {
    await res.body?.cancel();
    return tooBig;
  }
  const chunks = [];
  let received = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      if (received > MAX_BYTES) {
        await reader.cancel();
        return tooBig;
      }
      chunks.push(value);
    }
  } catch {
    return { skip: 'download was cut off' };
  }
  return { bytes: Buffer.concat(chunks), ext };
}

async function main() {
  let positionals;
  try {
    ({ positionals } = parseArgs({ allowPositionals: true }));
    if (positionals.length < 2) throw new Error('a name and at least one address');
  } catch {
    return fail('I did not understand what you gave me.', USAGE);
  }
  const [slug, ...urls] = positionals;
  const dir = requireSite(slug);
  const photosDir = join(dir, 'src', 'assets', 'photos');
  const infoFile = join(photosDir, 'photos.json');
  await mkdir(photosDir, { recursive: true });
  let info = {};
  if (existsSync(infoFile)) {
    try {
      info = JSON.parse(await readFile(infoFile, 'utf8'));
    } catch {
      return fail('photos.json in this site cannot be read.', `Open ${infoFile} and fix it (or replace it with {}), then run this again.`);
    }
  }

  let saved = 0;
  for (const url of urls) {
    const got = await download(url);
    if (got.skip) {
      console.error(`! Skipped ${url}: ${got.skip}.`);
      continue;
    }
    const n = nextPhotoNumber([...(await readdir(photosDir)), ...Object.keys(info)]);
    const file = `photo-${n}.${got.ext}`;
    await writeFile(join(photosDir, file), got.bytes);
    info[file] = { alt: '', source: url };
    await writeFile(infoFile, JSON.stringify(info, null, 2) + '\n');
    console.log(`✓ Saved ${file}`);
    saved++;
  }
  if (saved === 0) {
    // Not fail(): process.exit() while a cancelled download's socket is still closing aborts Node on Windows
    // (libuv assertion, exit code 0xC0000409). Same two lines and exit code 1, but the process ends by itself.
    process.stderr.write('✖ None of those addresses gave a photo.\n→ Right-click a picture, choose "Copy image address", and try again.\n');
    process.exitCode = 1;
    return;
  }
  console.log(`✓ ${saved} photo${saved === 1 ? '' : 's'} added. Next: write what each one shows in the "alt" field of photos.json.`);
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    fail('Something went wrong while saving the photos.', USAGE);
  }
}
