import { test } from 'node:test';
import { deepEqual, equal, ok, throws } from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { linkSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseTownState, readConfig, writeConfig, validateConfig } from '../scripts/lib/config.mjs';

const cli = resolve(import.meta.dirname, '../scripts/save-config.mjs');

const good = { homeTown: 'Delphi', state: 'IN', nearbyTowns: [{ town: 'Flora', state: 'IN' }], partnerGithub: 'some-user' };

test('parseTownState accepts a comma or a space and title-cases', () => {
  deepEqual(parseTownState('Terre Haute, IN'), { town: 'Terre Haute', state: 'IN' });
  deepEqual(parseTownState('kokomo in'), { town: 'Kokomo', state: 'IN' });
  equal(parseTownState('Kokomo'), null);
  equal(parseTownState(''), null);
});

test('parseTownState keeps a mixed-case town as typed', () => {
  deepEqual(parseTownState('DeMotte, IN'), { town: 'DeMotte', state: 'IN' });
  deepEqual(parseTownState('McCordsville in'), { town: 'McCordsville', state: 'IN' });
  deepEqual(parseTownState('TERRE HAUTE, in'), { town: 'Terre Haute', state: 'IN' });
});

test('validateConfig problems use plain words, not setting names', () => {
  const nine = Array.from({ length: 9 }, (_, i) => ({ town: `T${i}`, state: 'IN' }));
  const bad = [
    null,
    { ...good, homeTown: '' },
    { ...good, nearbyTowns: 'Flora' },
    { ...good, nearbyTowns: nine },
    { ...good, nearbyTowns: [{ town: '', state: 'IN' }] },
    { ...good, partnerGithub: 'bad user!' },
  ];
  for (const cfg of bad) {
    const problems = validateConfig(cfg);
    ok(problems.length > 0, JSON.stringify(cfg));
    for (const p of problems) ok(!/homeTown|nearbyTowns|partnerGithub/.test(p), p);
  }
  ok(validateConfig({ ...good, homeTown: '' }).includes('your home town is missing'));
  ok(validateConfig({ ...good, nearbyTowns: nine }).includes('you can list up to 8 nearby towns'));
  ok(validateConfig({ ...good, partnerGithub: 'bad user!' }).includes("your partner's GitHub name can only have letters, numbers and dashes"));
});

test('validateConfig passes a good config and reports problems', () => {
  deepEqual(validateConfig(good), []);
  ok(validateConfig({ ...good, state: 'Indiana' }).includes('state must be a two-letter code like IN'));
  ok(validateConfig({ ...good, partnerGithub: 'bad user!' }).length > 0);
  const nine = Array.from({ length: 9 }, (_, i) => ({ town: `T${i}`, state: 'IN' }));
  ok(validateConfig({ ...good, nearbyTowns: nine }).length > 0);
});

test('writeConfig then readConfig round-trips; readConfig on a missing file is null', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const path = join(dir, 'config.json');
    equal(readConfig(path), null);
    writeConfig(good, path);
    deepEqual(readConfig(path), good);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('writeConfig replaces the file in one step and leaves no temp file behind', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const path = join(dir, 'config.json');
    writeConfig(good, path);
    // A second name for the old file: a write in place would change it too, a swap does not.
    linkSync(path, join(dir, 'old.json'));
    writeConfig({ ...good, partnerGithub: 'other' }, path);
    deepEqual(readConfig(path), { ...good, partnerGithub: 'other' });
    deepEqual(readConfig(join(dir, 'old.json')), good);
    deepEqual(readdirSync(dir).sort(), ['config.json', 'old.json']);
    // When the swap fails (here the target is a folder), the temp file is cleaned up.
    const blocked = join(dir, 'blocked');
    mkdirSync(join(blocked, 'config.json'), { recursive: true });
    throws(() => writeConfig(good, join(blocked, 'config.json')));
    deepEqual(readdirSync(blocked), ['config.json']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('save-config CLI on a damaged settings file says to rename it, and that step works', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const env = { ...process.env, LSK_WORKSPACE: dir };
    const path = join(dir, 'config.json');
    writeFileSync(path, '{"homeTown": "Del');
    let r = spawnSync(process.execPath, [cli, '--home', 'Delphi, IN'], { env, encoding: 'utf8' });
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖ '), r.stderr);
    ok(!r.stderr.includes('    at '), r.stderr);
    const step = r.stderr.split('\n').find((l) => l.startsWith('→ '));
    ok(step.includes('Rename') && step.includes('config-damaged.json') && step.includes('config.json'), step);
    ok(!step.includes('Delete'), step);
    ok(!step.includes('--home'), step);
    unlinkSync(path); // not rmSync: on Node 25 for Windows it silently skips paths like "lsk tést-"
    r = spawnSync(process.execPath, [cli, '--home', 'Delphi, IN'], { env, encoding: 'utf8' });
    equal(r.status, 0, r.stderr);
    equal(readConfig(path).homeTown, 'Delphi');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('save-config CLI gives a next step that matches the problem', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const env = { ...process.env, LSK_WORKSPACE: dir };
    const stepOf = (r) => r.stderr.split('\n').find((l) => l.startsWith('→ '));
    const nine = Array.from({ length: 9 }, (_, i) => `Town${i}, IN`).join('; ');
    let r = spawnSync(process.execPath, [cli, '--home', 'Delphi, IN', '--nearby', nine], { env, encoding: 'utf8' });
    equal(r.status, 1);
    ok(r.stderr.includes('you can list up to 8 nearby towns'), r.stderr);
    ok(stepOf(r).includes('--nearby') && !stepOf(r).includes('--home'), stepOf(r));
    r = spawnSync(process.execPath, [cli, '--home', 'Delphi, IN', '--partner', 'bad user!'], { env, encoding: 'utf8' });
    equal(r.status, 1);
    ok(r.stderr.includes("your partner's GitHub name"), r.stderr);
    ok(stepOf(r).includes('--partner') && !stepOf(r).includes('--home'), stepOf(r));
    r = spawnSync(process.execPath, [cli, '--partner', 'some-user'], { env, encoding: 'utf8' });
    equal(r.status, 1);
    ok(r.stderr.includes('your home town is missing'), r.stderr);
    ok(stepOf(r).includes('--home'), stepOf(r));
    ok(!r.stderr.includes('homeTown') && !r.stderr.includes('partnerGithub'), r.stderr);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('save-config CLI writes, then merges a later partial call', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const env = { ...process.env, LSK_WORKSPACE: dir };
    let r = spawnSync(process.execPath, [cli, '--home', 'Delphi, IN', '--nearby', 'Flora, IN; Camden, IN', '--partner', 'some-user'], { env, encoding: 'utf8' });
    equal(r.status, 0, r.stderr);
    ok(r.stdout.startsWith('✓'));
    const expected = {
      homeTown: 'Delphi', state: 'IN',
      nearbyTowns: [{ town: 'Flora', state: 'IN' }, { town: 'Camden', state: 'IN' }],
      partnerGithub: 'some-user',
    };
    deepEqual(JSON.parse(await readFile(join(dir, 'config.json'), 'utf8')), expected);
    r = spawnSync(process.execPath, [cli, '--partner', 'other'], { env, encoding: 'utf8' });
    equal(r.status, 0, r.stderr);
    deepEqual(JSON.parse(await readFile(join(dir, 'config.json'), 'utf8')), { ...expected, partnerGithub: 'other' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('save-config CLI with only --home leaves the other settings empty but valid', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const env = { ...process.env, LSK_WORKSPACE: dir };
    const r = spawnSync(process.execPath, [cli, '--home', 'kokomo in'], { env, encoding: 'utf8' });
    equal(r.status, 0, r.stderr);
    deepEqual(JSON.parse(await readFile(join(dir, 'config.json'), 'utf8')), { homeTown: 'Kokomo', state: 'IN', nearbyTowns: [], partnerGithub: '' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('save-config CLI refuses more than 8 nearby towns and saves nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const env = { ...process.env, LSK_WORKSPACE: dir };
    const nine = Array.from({ length: 9 }, (_, i) => `Town${i}, IN`).join('; ');
    const r = spawnSync(process.execPath, [cli, '--home', 'Delphi, IN', '--nearby', nine], { env, encoding: 'utf8' });
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖ '));
    equal(readConfig(join(dir, 'config.json')), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('save-config CLI fails plainly on bad input with no stack trace', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const env = { ...process.env, LSK_WORKSPACE: dir };
    const r = spawnSync(process.execPath, [cli, '--home', 'Kokomo'], { env, encoding: 'utf8' });
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖ '));
    ok(r.stderr.includes('\n→ '));
    ok(!r.stderr.includes('    at '));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
