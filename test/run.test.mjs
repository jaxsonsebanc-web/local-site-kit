import { test } from 'node:test';
import { equal, deepEqual, throws, doesNotThrow, rejects } from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { run, checkShellArgs, wranglerEntry } from '../scripts/lib/run.mjs';

const runMjs = resolve(import.meta.dirname, '../scripts/lib/run.mjs');

test('run passes args with spaces and non-ASCII through untouched', async () => {
  const r = await run(process.execPath, ['-e', 'console.log(JSON.stringify(process.argv.slice(1)))', 'a b', 'José']);
  equal(r.code, 0);
  deepEqual(JSON.parse(r.stdout), ['a b', 'José']);
});

test('run honors cwd in a folder with spaces and accents', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const r = await run(process.execPath, ['-e', 'console.log(process.cwd())'], { cwd: dir });
    equal(r.stdout.trim(), await realpath(dir));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('run reports a non-zero exit code and stderr', async () => {
  const r = await run(process.execPath, ['-e', 'console.error("boom"); process.exit(3)']);
  equal(r.code, 3);
  equal(r.stderr.trim(), 'boom');
});

test('run tees output to logFile', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const logFile = join(dir, 'out.log');
    await run(process.execPath, ['-e', 'console.log("to-out"); console.error("to-err")'], { logFile });
    const log = readFileSync(logFile, 'utf8');
    equal(log.includes('to-out'), true);
    equal(log.includes('to-err'), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('checkShellArgs rejects shell metacharacters', () => {
  throws(() => checkShellArgs(['install', '&', 'calc']));
  throws(() => checkShellArgs(['a b']));
  doesNotThrow(() => checkShellArgs(['run', 'build']));
  doesNotThrow(() => checkShellArgs(['install', '@scope/pkg@1.2.3', '--flag=x', 'a:b', 'c/d+e']));
});

test('run runs npm through the shell without a deprecation warning', async () => {
  const r = await run('npm', ['--version']);
  equal(r.code, 0);
  equal(/^\d+\.\d+\.\d+/.test(r.stdout.trim()), true);
  equal(r.stderr.includes('DEP0190'), false);
});

test('run refuses unsafe npm args before spawning anything', async () => {
  await rejects(run('npm', ['install', '&', 'calc']), /Unsafe argument/);
});

test('run reports a missing program as a failure, not a crash', async () => {
  const r = await run('lsk-no-such-program', []);
  equal(r.code, -1);
  equal(r.stderr.length > 0, true);
});

test('wranglerEntry points at the pinned wrangler under the kit root', () => {
  const p = wranglerEntry().replaceAll('\\', '/');
  equal(p.endsWith('/node_modules/wrangler/bin/wrangler.js'), true);
});

test('fail prints the two-line message to stderr and exits 1', () => {
  const code = `import(${JSON.stringify(pathToFileURL(runMjs).href)}).then(m=>m.fail('Thing broke.','Run /setup again.'))`;
  const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8' });
  equal(r.status, 1);
  equal(r.stderr, '✖ Thing broke.\n→ Run /setup again.\n');
  equal(r.stdout, '');
});
