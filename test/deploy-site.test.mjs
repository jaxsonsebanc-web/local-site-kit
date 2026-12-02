import { test } from 'node:test';
import { equal, ok } from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const deploySite = pathToFileURL(resolve(import.meta.dirname, '../scripts/deploy-site.mjs')).href;

// recordLive ends with failSoft, which sets the exit code, so it runs in a child process.
function runRecordLive(indexPath, upsertBody = '') {
  const code = `
    const m = await import(${JSON.stringify(deploySite)});
    const upsert = ${upsertBody || 'undefined'};
    m.recordLive('joes-lawn', { name: 'Joes Lawn' }, 'https://joes-lawn-7xq.pages.dev', { indexPath: ${JSON.stringify(indexPath)}, upsert });
    console.log('after');
  `;
  return spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
}

test('recordLive prints LIVE first, then says plainly when the index cannot be written', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const indexPath = join(dir, 'index.csv');
    await mkdir(indexPath); // a folder where the file should be: writing fails with EISDIR
    const r = runRecordLive(indexPath);
    equal(r.status, 1);
    ok(r.stdout.indexOf('LIVE https://joes-lawn-7xq.pages.dev') >= 0, r.stdout);
    ok(r.stdout.indexOf('✓') < r.stdout.indexOf('LIVE'));
    ok(r.stdout.endsWith('after\n'), 'it returns instead of exiting');
    equal(r.stderr, "✖ The site is live, but I couldn't update sites/index.csv.\n→ Tell your partner.\n");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('recordLive tells you to close Excel when the index file is locked', () => {
  const r = runRecordLive('unused.csv', "() => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); }");
  equal(r.status, 1);
  ok(r.stdout.includes('LIVE https://joes-lawn-7xq.pages.dev'));
  equal(
    r.stderr,
    "✖ The site is live, but I couldn't update sites/index.csv.\n→ Close index.csv in Excel, then run: node scripts/deploy-site.mjs joes-lawn\n",
  );
});

test('recordLive is quiet on stderr and exits 0 when the row is saved', () => {
  const r = runRecordLive('unused.csv', '() => {}');
  equal(r.status, 0);
  equal(r.stderr, '');
  ok(r.stdout.includes('LIVE https://joes-lawn-7xq.pages.dev'));
});
