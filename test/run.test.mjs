import { test } from 'node:test';
import { equal, deepEqual, throws, doesNotThrow, rejects } from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { readFileSync, writeFileSync } from 'node:fs';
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

test('run creates a missing log folder and still writes the log', { timeout: 15000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const logFile = join(dir, 'new folder', 'deeper', 'out.log');
    const r = await run(process.execPath, ['-e', 'console.log("to-out"); console.error("to-err")'], { logFile });
    equal(r.code, 0);
    equal(r.stdout.trim(), 'to-out');
    const log = readFileSync(logFile, 'utf8');
    equal(log.includes('to-out'), true);
    equal(log.includes('to-err'), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('run still finishes when the log file cannot be opened at all', { timeout: 15000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    // The log's parent is a file, so neither the folder nor the log can be made.
    const blocker = join(dir, 'blocker');
    writeFileSync(blocker, 'not a folder');
    const logFile = join(blocker, 'out.log');
    const code = `import(${JSON.stringify(pathToFileURL(runMjs).href)}).then(m=>m.run(process.execPath,['-e','console.log(42)'],{logFile:${JSON.stringify(logFile)}})).then(r=>console.log(JSON.stringify(r)))`;
    const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 10000 });
    equal(r.status, 0, r.stderr);
    equal(r.stderr.includes('Unhandled'), false, r.stderr);
    equal(r.stderr.includes('    at '), false, r.stderr);
    const result = JSON.parse(r.stdout);
    equal(result.code, 0);
    equal(result.stdout.trim(), '42');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('run gives the child no open stdin, so a program reading stdin does not hang', { timeout: 15000 }, async () => {
  // If stdin is left open the child would wait forever; its own 5-second timer makes it exit 2 instead.
  const child = 'setTimeout(()=>process.exit(2),5000); process.stdin.resume(); process.stdin.on("end",()=>process.exit(0))';
  const r = await run(process.execPath, ['-e', child]);
  equal(r.code, 0);
});

test('checkShellArgs rejects shell metacharacters', () => {
  throws(() => checkShellArgs(['install', '&', 'calc']));
  throws(() => checkShellArgs(['a b']));
  doesNotThrow(() => checkShellArgs(['run', 'build']));
  doesNotThrow(() => checkShellArgs(['install', '@scope/pkg@1.2.3', '--flag=x', 'a:b', 'c/d+e']));
});

// Node prints DEP0190 on the stderr of the process that calls spawn, not the child's,
// so the npm call runs inside a fresh node process and that process's stderr is checked.
test('run runs npm through the shell without a deprecation warning', { timeout: 60000 }, () => {
  const code = `import(${JSON.stringify(pathToFileURL(runMjs).href)}).then(m=>m.run('npm',['--version'])).then(r=>console.log(JSON.stringify(r)))`;
  const env = { ...process.env };
  delete env.NODE_NO_WARNINGS;
  delete env.NODE_OPTIONS;
  const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', env, timeout: 50000 });
  equal(r.status, 0, r.stderr);
  equal(r.stderr.includes('DEP0190'), false, r.stderr);
  const result = JSON.parse(r.stdout);
  equal(result.code, 0);
  equal(/^\d+\.\d+\.\d+/.test(result.stdout.trim()), true);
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

test('failSoft prints the same two lines, sets exit code 1 and does not exit', () => {
  const code = `import(${JSON.stringify(pathToFileURL(runMjs).href)}).then(m=>{m.failSoft('Thing broke.','Run /setup again.');console.log('still running')})`;
  const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8' });
  equal(r.status, 1);
  equal(r.stderr, '✖ Thing broke.\n→ Run /setup again.\n');
  equal(r.stdout, 'still running\n');
});
