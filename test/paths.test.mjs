import { test } from 'node:test';
import { equal, ok } from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as paths from '../scripts/lib/paths.mjs';

const { newRunDir, latestRunDir } = paths;

test('newRunDir adds -2 on a collision and writes run.json', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const a = newRunDir('2026-12-01', 'delphi', tmp);
    const b = newRunDir('2026-12-01', 'delphi', tmp);
    const c = newRunDir('2026-12-01', 'delphi', tmp);
    equal(basename(a), '2026-12-01-delphi');
    equal(basename(b), '2026-12-01-delphi-2');
    equal(basename(c), '2026-12-01-delphi-3');
    const meta = JSON.parse(await readFile(join(a, 'run.json'), 'utf8'));
    ok(!Number.isNaN(Date.parse(meta.createdAt)));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('latestRunDir picks the newest createdAt, not the newest name', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  const empty = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const t1 = new Date('2026-12-01T10:00:00Z');
    const t2 = new Date('2026-12-01T11:00:00Z');
    newRunDir('2026-12-01', 'zzz', tmp, t1);
    newRunDir('2026-12-01', 'aaa', tmp, t2);
    ok(latestRunDir(tmp).endsWith('-aaa'));
    equal(latestRunDir(empty), null);
    equal(latestRunDir(join(empty, 'missing')), null);
  } finally {
    await rm(tmp, { recursive: true, force: true });
    await rm(empty, { recursive: true, force: true });
  }
});

test('latestRunDir with doneOnly skips runs that did not finish', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const mark = (name, createdAt, extra) => {
      const dir = join(tmp, name);
      mkdirSync(dir);
      writeFileSync(join(dir, 'run.json'), JSON.stringify({ createdAt, ...extra }));
    };
    mark('a-done', '2026-12-01T10:00:00Z', { status: 'done' });
    mark('b-failed', '2026-12-01T11:00:00Z', { status: 'failed' });
    mark('c-nostatus', '2026-12-01T12:00:00Z', {});
    mark('d-running', '2026-12-01T13:00:00Z', { status: 'running' });
    ok(latestRunDir(tmp, { doneOnly: true }).endsWith('a-done'));
    ok(latestRunDir(tmp).endsWith('d-running')); // the default is unchanged
    ok(latestRunDir(tmp, {}).endsWith('d-running'));
    unlinkSync(join(tmp, 'a-done', 'run.json')); // gone: no finished run is left
    equal(latestRunDir(tmp, { doneOnly: true }), null);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('default paths sit under the workspace and BIN_DIR does not move', () => {
  equal(paths.WORKSPACE, process.env.LSK_WORKSPACE ? resolve(process.env.LSK_WORKSPACE) : join(paths.ROOT, 'workspace'));
  equal(paths.BIN_DIR, join(paths.ROOT, 'workspace', 'bin'));
  equal(paths.scraperPath(), join(paths.BIN_DIR, 'google-maps-scraper.exe'));
  equal(paths.CONFIG_PATH, join(paths.WORKSPACE, 'config.json'));
  equal(paths.LEADS_DIR, join(paths.WORKSPACE, 'leads'));
  equal(paths.SITES_DIR, join(paths.WORKSPACE, 'sites'));
  equal(paths.SEEN_PATH, join(paths.LEADS_DIR, 'seen.json'));
  equal(paths.SKIP_LIST_PATH, join(paths.WORKSPACE, 'skip-list.csv'));
  equal(paths.SITES_INDEX, join(paths.SITES_DIR, 'index.csv'));
  equal(paths.WRANGLER_SCRATCH, join(paths.WORKSPACE, '.wrangler-scratch'));
});

test('an empty LSK_WORKSPACE is ignored and a relative one is made absolute', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const url = pathToFileURL(resolve(import.meta.dirname, '../scripts/lib/paths.mjs')).href;
    const code = `import(${JSON.stringify(url)}).then(m=>console.log(JSON.stringify({w:m.WORKSPACE,r:m.ROOT,cwd:process.cwd()})))`;
    let r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', cwd: tmp, env: { ...process.env, LSK_WORKSPACE: '' } });
    equal(r.status, 0, r.stderr);
    let o = JSON.parse(r.stdout);
    equal(o.w, join(o.r, 'workspace'));
    r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', cwd: tmp, env: { ...process.env, LSK_WORKSPACE: 'my ws' } });
    equal(r.status, 0, r.stderr);
    o = JSON.parse(r.stdout);
    ok(isAbsolute(o.w));
    equal(o.w, join(o.cwd, 'my ws'));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('LSK_WORKSPACE moves everything except BIN_DIR', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const url = pathToFileURL(resolve(import.meta.dirname, '../scripts/lib/paths.mjs')).href;
    const code = `import(${JSON.stringify(url)}).then(m=>console.log(JSON.stringify({w:m.WORKSPACE,b:m.BIN_DIR,r:m.ROOT,c:m.CONFIG_PATH,s:m.SITES_INDEX,x:m.scraperPath()})))`;
    const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', env: { ...process.env, LSK_WORKSPACE: tmp } });
    equal(r.status, 0, r.stderr);
    const o = JSON.parse(r.stdout);
    equal(o.w, tmp);
    equal(o.b, join(o.r, 'workspace', 'bin'));
    equal(o.x, join(o.b, 'google-maps-scraper.exe'));
    equal(o.c, join(tmp, 'config.json'));
    equal(o.s, join(tmp, 'sites', 'index.csv'));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
