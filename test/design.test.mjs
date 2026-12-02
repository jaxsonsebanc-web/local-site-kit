import { test } from 'node:test';
import { deepEqual, equal, match, ok, throws } from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { UNSAFE_NEXT, afterRun, design, launchSpec, launcherPath } from '../scripts/design.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const CLI = join(ROOT, 'scripts', 'design.mjs');
const SCRIPTS = join(ROOT, '.claude', 'skills', 'impeccable', 'scripts');

/** Records what design() asks to start, and ends the fake child with the given exit code (or signal). */
function fakeSpawn(code, signal = null) {
  const calls = [];
  const spawn = (file, args, options) => {
    calls.push({ file, args, options });
    const child = new EventEmitter();
    setImmediate(() => child.emit('close', code, signal));
    return child;
  };
  return { spawn, calls };
}

test('launcherPath is the .cmd launcher on Windows and the sh launcher elsewhere', () => {
  equal(launcherPath('win32', ROOT), join(SCRIPTS, 'impeccable.cmd'));
  equal(launcherPath('linux', ROOT), join(SCRIPTS, 'impeccable'));
});

test('launchSpec runs the .cmd launcher through cmd with every argument quoted, in the given folder', () => {
  const launcher = join(SCRIPTS, 'impeccable.cmd');
  const spec = launchSpec({ platform: 'win32', launcher, args: ['font-fetch', 'Alfa Slab One', '--out', 'public/fonts'], cwd: 'C:\\site', comspec: 'cmd.exe' });
  equal(spec.file, 'cmd.exe');
  // /v:off: a ! stays literal even where the registry turns delayed expansion on, which /d doesn't override.
  deepEqual(spec.args, ['/d', '/v:off', '/s', '/c', `""${launcher}" "font-fetch" "Alfa Slab One" "--out" "public/fonts""`]);
  equal(spec.options.cwd, 'C:\\site');
  equal(spec.options.windowsVerbatimArguments, true);
});

test('launchSpec runs the sh launcher directly elsewhere', () => {
  const spec = launchSpec({ platform: 'linux', launcher: '/kit/impeccable', args: ['context'], cwd: '/site' });
  equal(spec.file, '/kit/impeccable');
  deepEqual(spec.args, ['context']);
  equal(spec.options.cwd, '/site');
});

test('launchSpec refuses an argument cmd would not pass through intact', () => {
  for (const bad of ['say "hi"', '100%', 'two\nlines', 'folder\\']) {
    throws(() => launchSpec({ platform: 'win32', launcher: 'x.cmd', args: [bad], cwd: '.' }), /can't pass/, JSON.stringify(bad));
  }
});

test('design runs the launcher with the site folder as its working folder and returns its exit code', async () => {
  const sitesDir = await mkdtemp(join(tmpdir(), 'lsk design-'));
  try {
    const { spawn, calls } = fakeSpawn(3);
    const code = await design({ slug: 'bobs-lawn-care', args: ['concept-seed', '--scope', 'direction'], sitesDir, spawn, platform: 'linux', root: ROOT });
    equal(code, 3);
    equal(calls.length, 1);
    equal(calls[0].options.cwd, join(sitesDir, 'bobs-lawn-care'));
    deepEqual(calls[0].args, ['concept-seed', '--scope', 'direction']);
  } finally {
    await rm(sitesDir, { recursive: true, force: true });
  }
});

test('design resolves null, not -1, when a signal stops the command', async () => {
  const sitesDir = await mkdtemp(join(tmpdir(), 'lsk design-'));
  try {
    const { spawn } = fakeSpawn(null, 'SIGTERM');
    equal(await design({ slug: 'bobs-lawn-care', args: ['context'], sitesDir, spawn, platform: 'linux', root: ROOT }), null);
  } finally {
    await rm(sitesDir, { recursive: true, force: true });
  }
});

test('afterRun: a start failure and a stopped command are problems, a non-zero code gets one next step and passes through', () => {
  match(afterRun(-1).problem.join(' '), /would not start/);
  const stopped = afterRun(null).problem.join(' ');
  ok(!/would not start/.test(stopped), stopped);
  match(stopped, /stopped/);
  const two = afterRun(2);
  equal(two.exitCode, 2);
  equal(two.problem, undefined);
  match(two.next, /^→ [^\n]+$/);
  match(two.next, /\b2\b/);
  deepEqual(afterRun(0), { exitCode: 0 });
});

test('the next step after a refused argument names every kind cmd refuses', () => {
  for (const kind of [/quotes/, /%/, /line breaks/, /\\/]) match(UNSAFE_NEXT, kind);
});

test('design refuses a bad slug before starting anything', async () => {
  const { spawn, calls } = fakeSpawn(0);
  let err;
  try {
    await design({ slug: '../kit', args: ['context'], sitesDir: tmpdir(), spawn, platform: 'linux', root: ROOT });
  } catch (e) {
    err = e;
  }
  ok(err, 'a bad slug throws');
  equal(calls.length, 0);
});

function runCli(args, ws) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, LSK_WORKSPACE: ws } });
}

test('the CLI explains a bad slug, a missing site and a missing command, and exits 1', async () => {
  const ws = await mkdtemp(join(tmpdir(), 'lsk design-ws-'));
  try {
    let r = runCli(['Bad Name', 'context'], ws);
    equal(r.status, 1);
    match(r.stderr, /✖ .*\n→ /);

    r = runCli(['bobs-lawn-care', 'context'], ws);
    equal(r.status, 1);
    match(r.stderr, /There is no site called "bobs-lawn-care"/);

    mkdirSync(join(ws, 'sites', 'bobs-lawn-care'), { recursive: true });
    writeFileSync(join(ws, 'sites', 'bobs-lawn-care', 'site.json'), '{}');
    r = runCli(['bobs-lawn-care'], ws);
    equal(r.status, 1);
    match(r.stderr, /→ Run it like: node scripts\/design\.mjs/);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});
