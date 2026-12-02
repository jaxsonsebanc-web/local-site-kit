import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { OUTCOMES, applyBatch, readChecks } from '../scripts/lib/checks.mjs';
import { holdOpen } from './fixtures/hold-open.mjs';
import { cand, makeRun, tempWorkspace } from './fixtures/make-run.mjs';

const CLI = resolve(import.meta.dirname, '../scripts/record-check.mjs');
const IDS = new Set(['7655550100', '7655550101', '7655550102']);
const TODAY = '2026-12-01';

test('OUTCOMES lists the three outcomes', () => {
  deepEqual(OUTCOMES, ['confirmed_no_site', 'has_site', 'unsure']);
});

test('applyBatch applies a valid batch and defaults checkedOn to today', () => {
  const { checks, errors } = applyBatch({}, [
    { id: '7655550100', outcome: 'confirmed_no_site', evidence: 'No website in search results' },
    { id: '7655550101', outcome: 'has_site', evidence: 'bobs.example', checkedOn: '2026-11-30' },
  ], IDS, TODAY);
  deepEqual(errors, []);
  deepEqual(checks, {
    7655550100: { outcome: 'confirmed_no_site', evidence: 'No website in search results', checkedOn: TODAY },
    7655550101: { outcome: 'has_site', evidence: 'bobs.example', checkedOn: '2026-11-30' },
  });
});

test('applyBatch never mutates its input, and a later batch overwrites the same id', () => {
  const first = { 7655550100: { outcome: 'unsure', evidence: 'blocked', checkedOn: '2026-11-20' } };
  const snapshot = structuredClone(first);
  const { checks } = applyBatch(first, [{ id: '7655550100', outcome: 'has_site', evidence: 'found it' }], IDS, TODAY);
  deepEqual(first, snapshot);
  deepEqual(checks[7655550100], { outcome: 'has_site', evidence: 'found it', checkedOn: TODAY });
});

test('applyBatch reports every problem in plain words and changes nothing', () => {
  const before = { 7655550102: { outcome: 'unsure', evidence: 'x', checkedOn: '2026-11-20' } };
  const { checks, errors } = applyBatch(before, [
    { id: '7655550100', outcome: 'maybe', evidence: 'ok' },
    { id: '7655550101', outcome: 'has_site', evidence: '  ' },
    { id: '9999999999', outcome: 'has_site', evidence: 'ok' },
    { id: '7655550102', outcome: 'has_site', evidence: 'ok', checkedOn: 'yesterday' },
    { id: '7655550102', outcome: 'has_site', evidence: 'ok', checkedOn: '2026-02-31' },
    { outcome: 'has_site', evidence: 'ok' },
    'nonsense',
  ], IDS, TODAY);
  deepEqual(checks, before);
  equal(errors[0], '7655550100: outcome must be one of confirmed_no_site, has_site, unsure');
  ok(/^7655550101: .*evidence/.test(errors[1]), errors[1]);
  ok(/^9999999999: .*not one of this search's candidates/.test(errors[2]), errors[2]);
  ok(/^7655550102: .*date/.test(errors[3]), errors[3]);
  ok(/^7655550102: .*date/.test(errors[4]), errors[4]);
  ok(/^item 6: .*id/.test(errors[5]), errors[5]);
  ok(/^item 7: /.test(errors[6]), errors[6]);
  equal(errors.length, 7);
});

test('applyBatch rejects a batch that is not a non-empty list', () => {
  equal(applyBatch({}, {}, IDS, TODAY).errors.length, 1);
  equal(applyBatch({}, [], IDS, TODAY).errors.length, 1);
});

test('applyBatch counts what it applied by outcome, once per id however the id is written', () => {
  const zero = { confirmed_no_site: 0, has_site: 0, unsure: 0 };
  const { counts, errors } = applyBatch({}, [
    { id: '7655550100', outcome: 'unsure', evidence: 'blocked' },
    { id: '765-555-0100', outcome: 'confirmed_no_site', evidence: 'nothing found' }, // same lead, the later one wins
    { id: 7655550101, outcome: 'has_site', evidence: 'bob.example' },
  ], IDS, TODAY);
  deepEqual(errors, []);
  deepEqual(counts, { ...zero, confirmed_no_site: 1, has_site: 1 });
  // Nothing applied, nothing counted.
  deepEqual(applyBatch({}, [{ id: '7655550100', outcome: 'maybe', evidence: 'x' }], IDS, TODAY).counts, zero);
  deepEqual(applyBatch({}, [], IDS, TODAY).counts, zero);
});

test('readChecks: a missing file is empty, a damaged file says so', async () => {
  const { ws, leads } = await tempWorkspace();
  try {
    const dir = await makeRun(leads, 'r1', { candidates: [] });
    deepEqual(readChecks(dir), {});
    await writeFile(join(dir, 'checks.json'), '{nope');
    let err;
    try {
      readChecks(dir);
    } catch (e) {
      err = e;
    }
    equal(err?.code, 'CHECKS_DAMAGED');
    equal(err?.path, join(dir, 'checks.json')); // so a CLI can say which file to move
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

// --- the command line ---

function cli(ws, args) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, LSK_WORKSPACE: ws } });
}

async function setup() {
  const { ws, leads } = await tempWorkspace();
  const dir = await makeRun(leads, '2026-12-01-delphi', {
    candidates: [cand('7655550100'), cand('7655550101'), cand('7655550102')],
  });
  return { ws, leads, dir, batch: join(ws, 'batch.json') };
}

test('CLI: a 3-item batch is saved and summarised', async () => {
  const { ws, dir, batch } = await setup();
  try {
    await writeFile(batch, JSON.stringify([
      { id: '7655550100', outcome: 'confirmed_no_site', evidence: 'nothing found' },
      { id: '7655550101', outcome: 'has_site', evidence: 'bob.example' },
      { id: '7655550102', outcome: 'unsure', evidence: 'search was blocked' },
    ]));
    const r = cli(ws, ['--batch', batch]);
    equal(r.status, 0, r.stderr);
    ok(r.stdout.includes('Saved 3 checks: 1 no website, 1 has a website, 1 unsure.'), r.stdout);
    const saved = JSON.parse(await readFile(join(dir, 'checks.json'), 'utf8'));
    equal(Object.keys(saved).length, 3);
    ok(/^\d{4}-\d{2}-\d{2}$/.test(saved['7655550100'].checkedOn));
    deepEqual(readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: a single check says "1 check", and an explicit run folder works', async () => {
  const { ws, dir, batch } = await setup();
  try {
    await writeFile(batch, JSON.stringify([{ id: '7655550100', outcome: 'unsure', evidence: 'blocked' }]));
    const r = cli(ws, [dir, '--batch', batch]);
    equal(r.status, 0, r.stderr);
    ok(r.stdout.includes('Saved 1 check: 0 no website, 0 has a website, 1 unsure.'), r.stdout);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: one lead named twice in a batch is one check, counted by its last outcome', async () => {
  const { ws, batch } = await setup();
  try {
    await writeFile(batch, JSON.stringify([
      { id: '7655550100', outcome: 'unsure', evidence: 'blocked' },
      { id: '(765) 555-0100', outcome: 'confirmed_no_site', evidence: 'nothing found' },
    ]));
    const r = cli(ws, ['--batch', batch]);
    equal(r.status, 0, r.stderr);
    equal(r.stdout, '✓ Saved 1 check: 1 no website, 0 has a website, 0 unsure.\n');
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: a damaged checks.json says move it; one held open by another program says close it', async () => {
  const { ws, dir, batch } = await setup();
  try {
    await writeFile(batch, JSON.stringify([{ id: '7655550100', outcome: 'has_site', evidence: 'ok' }]));
    const checksPath = join(dir, 'checks.json');
    await writeFile(checksPath, '{nope');
    let r = cli(ws, ['--batch', batch]);
    equal(r.status, 1);
    equal(r.stderr, `✖ The saved checks for this search are damaged and cannot be read.\n→ Move ${checksPath} somewhere else, then run this again.\n`);

    await writeFile(checksPath, '{}\n');
    const release = await holdOpen(checksPath, 'None');
    try {
      r = cli(ws, ['--batch', batch]);
    } finally {
      await release();
    }
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖') && !r.stderr.includes('damaged'), r.stderr);
    ok(r.stderr.endsWith('→ Close checks.json if it is open in another program, then run this again.\n'), r.stderr);
    equal(await readFile(checksPath, 'utf8'), '{}\n');
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: a bad batch exits 1 and leaves checks.json byte-identical', async () => {
  const { ws, dir, batch } = await setup();
  try {
    await writeFile(batch, JSON.stringify([{ id: '7655550100', outcome: 'has_site', evidence: 'ok' }]));
    equal(cli(ws, ['--batch', batch]).status, 0);
    const before = await readFile(join(dir, 'checks.json'));
    await writeFile(batch, JSON.stringify([
      { id: '7655550101', outcome: 'has_site', evidence: 'ok' },
      { id: '7655550102', outcome: 'maybe', evidence: 'ok' },
    ]));
    const r = cli(ws, ['--batch', batch]);
    equal(r.status, 1);
    ok(r.stderr.includes('✖') && r.stderr.includes('7655550102: outcome must be one of'), r.stderr);
    ok(r.stderr.includes('→'), r.stderr);
    ok(!r.stderr.includes('at file:'), 'no stack trace');
    deepEqual(await readFile(join(dir, 'checks.json')), before);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: a missing, unreadable or damaged batch file fails plainly', async () => {
  const { ws, batch } = await setup();
  try {
    let r = cli(ws, []);
    equal(r.status, 1);
    ok(r.stderr.includes('✖') && r.stderr.includes('→'), r.stderr);
    r = cli(ws, ['--batch', join(ws, 'nope.json')]);
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖'), r.stderr);
    await writeFile(batch, '{not json');
    r = cli(ws, ['--batch', batch]);
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖') && !r.stderr.includes('SyntaxError'), r.stderr);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: no finished search, or a search not yet filtered, fails with the next step', async () => {
  const { ws, leads } = await tempWorkspace();
  try {
    const empty = join(ws, 'b.json');
    await writeFile(empty, '[]');
    let r = cli(ws, ['--batch', empty]);
    equal(r.status, 1);
    ok(r.stderr.includes('search first'), r.stderr);
    await makeRun(leads, '2026-12-01-delphi', {});
    r = cli(ws, ['--batch', empty]);
    equal(r.status, 1);
    ok(r.stderr.includes('node scripts/filter-leads.mjs'), r.stderr);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: a header-only candidates.csv means no candidates, not a crash', async () => {
  const { ws, leads } = await tempWorkspace();
  try {
    await makeRun(leads, '2026-12-01-delphi', { candidates: [] });
    const batch = join(ws, 'b.json');
    await writeFile(batch, JSON.stringify([{ id: '7655550100', outcome: 'has_site', evidence: 'x' }]));
    const r = cli(ws, ['--batch', batch]);
    equal(r.status, 1);
    ok(r.stderr.includes('7655550100') && !r.stderr.includes('at file:'), r.stderr);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});
