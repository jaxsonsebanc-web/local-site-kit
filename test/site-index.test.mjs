import { test } from 'node:test';
import { equal, deepEqual } from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { upsertSiteIndex } from '../scripts/lib/site-index.mjs';
import { readCsvObjects } from '../scripts/lib/csv.mjs';

test('upsertSiteIndex replaces a row by slug and keeps the others', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const path = join(dir, 'sites', 'index.csv');
    const row = (slug, url) => ({ slug, name: `${slug}, Inc.`, url, project: slug, deployedAt: '2026-12-01T10:00:00.000Z' });
    upsertSiteIndex(path, row('joes-lawn', 'https://one.pages.dev'));
    upsertSiteIndex(path, row('bobs-trees', 'https://bob.pages.dev'));
    upsertSiteIndex(path, row('joes-lawn', 'https://two.pages.dev'));
    const rows = readCsvObjects(path);
    equal(rows.length, 2);
    deepEqual(
      rows.map((r) => [r.slug, r.url]),
      [
        ['joes-lawn', 'https://two.pages.dev'],
        ['bobs-trees', 'https://bob.pages.dev'],
      ],
    );
    equal(rows[0].name, 'joes-lawn, Inc.');
    deepEqual(Object.keys(rows[0]), ['slug', 'name', 'url', 'project', 'deployedAt']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
