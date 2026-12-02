import { test } from 'node:test';
import { deepEqual, equal } from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { countRows, runScraper } from '../scripts/lib/scraper.mjs';

const FAKE = join(import.meta.dirname, 'fixtures', 'fake-scraper.mjs');

async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    await writeFile(join(dir, 'run.json'), '{}'); // the fake scraper reads it
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Runs the fake scraper in the given mode. FAKE_MODE reaches the child through process.env. */
async function scrapeWith(dir, mode) {
  const before = process.env.FAKE_MODE;
  if (mode) process.env.FAKE_MODE = mode;
  else delete process.env.FAKE_MODE;
  try {
    return await runScraper({ scraper: FAKE, queriesPath: join(dir, 'q.txt'), resultsPath: join(dir, 'raw.csv'), depth: 1, cwd: dir, logFile: join(dir, 'scrape.log') });
  } finally {
    if (before === undefined) delete process.env.FAKE_MODE;
    else process.env.FAKE_MODE = before;
  }
}

test('runScraper counts the rows a good run saved', async () => {
  await withTemp(async (dir) => {
    deepEqual(await scrapeWith(dir, null), { crashed: false, rows: 3 });
    equal(countRows(join(dir, 'raw.csv')), 3);
  });
});

test('runScraper tells an empty result from a crash', async () => {
  await withTemp(async (dir) => {
    deepEqual(await scrapeWith(dir, 'empty'), { crashed: false, rows: 0 });
  });
  await withTemp(async (dir) => {
    deepEqual(await scrapeWith(dir, 'crash'), { crashed: true, rows: 0 });
  });
  await withTemp(async (dir) => {
    deepEqual(await scrapeWith(dir, 'none'), { crashed: false, rows: 0 });
  });
});
