import { test } from 'node:test';
import { doesNotThrow, equal, match, rejects, throws } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ASSET, SHA256, assertWindows, downloadTo, installedOk, sha256File } from '../scripts/get-scraper.mjs';

const ABC_SHA = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'lsk-scraper-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('assertWindows accepts win32 and refuses everything else', () => {
  doesNotThrow(() => assertWindows('win32'));
  throws(() => assertWindows('darwin'), /Windows only/);
  throws(() => assertWindows('linux'), /Windows only/);
});

test('the pinned values look right', () => {
  match(SHA256, /^[0-9a-f]{64}$/);
  match(ASSET, /windows-amd64\.exe$/);
});

test('sha256File hashes a file', async () => {
  await withTemp(async (dir) => {
    const p = join(dir, 'f.bin');
    await writeFile(p, 'abc');
    equal(await sha256File(p), ABC_SHA);
  });
});

test('installedOk: missing is false, wrong hash is false, right hash is true', async () => {
  await withTemp(async (dir) => {
    const p = join(dir, 'f.bin');
    equal(await installedOk(p, ABC_SHA), false);
    await writeFile(p, 'abd');
    equal(await installedOk(p, ABC_SHA), false);
    await writeFile(p, 'abc');
    equal(await installedOk(p, ABC_SHA), true);
  });
});

function fakeResponse(chunks, { status = 200, failAfter = false } = {}) {
  const body = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(Buffer.from(c));
      if (failAfter) controller.error(new Error('connection reset'));
      else controller.close();
    },
  });
  return { ok: status >= 200 && status < 300, status, body };
}

test('downloadTo streams the body into the file', async () => {
  await withTemp(async (dir) => {
    const dest = join(dir, 'out.part');
    await downloadTo('https://example.invalid/x', dest, async () => fakeResponse(['a', 'b', 'c']));
    equal(readFileSync(dest, 'utf8'), 'abc');
  });
});

test('downloadTo rejects on a non-200 status and leaves no file', async () => {
  await withTemp(async (dir) => {
    const dest = join(dir, 'out.part');
    await rejects(downloadTo('https://example.invalid/x', dest, async () => fakeResponse([], { status: 404 })), /404/);
    equal(existsSync(dest), false);
  });
});

test('downloadTo rejects when the network call fails', async () => {
  await withTemp(async (dir) => {
    const dest = join(dir, 'out.part');
    await rejects(
      downloadTo('https://example.invalid/x', dest, async () => {
        throw new TypeError('fetch failed');
      }),
      /fetch failed/,
    );
    equal(existsSync(dest), false);
  });
});

test('downloadTo rejects when the stream is cut off, and removes the partial file', async () => {
  await withTemp(async (dir) => {
    const dest = join(dir, 'out.part');
    await rejects(
      downloadTo('https://example.invalid/x', dest, async () => fakeResponse(['abc'], { failAfter: true })),
      /connection reset/,
    );
    equal(existsSync(dest), false);
  });
});
