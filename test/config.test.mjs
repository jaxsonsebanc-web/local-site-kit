import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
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
