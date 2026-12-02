import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseCsv, toCsv } from '../scripts/lib/csv.mjs';
import { DNC_NOTICE, SHEET_COLUMNS, UNSURE_COLUMNS, sheetRows, updateSeen } from '../scripts/lib/sheet.mjs';
import { holdOpen } from './fixtures/hold-open.mjs';
import { cand, makeRun, tempWorkspace } from './fixtures/make-run.mjs';

const CLI = resolve(import.meta.dirname, '../scripts/make-sheet.mjs');
const RECORD_CLI = resolve(import.meta.dirname, '../scripts/record-check.mjs');
const DNC = 'This list has not been checked against the Do-Not-Call registry. Read docs/CALLING-RULES.md before calling.';
const chk = (outcome, evidence = 'ev', checkedOn = '2026-12-01') => ({ outcome, evidence, checkedOn });

test('constants match the brief', () => {
  deepEqual(SHEET_COLUMNS, ['Business', 'Trade', 'Phone', 'Town', 'Address', 'Rating', 'Reviews', 'What they have now', 'Maps link', 'Checked on', 'Status', 'Notes']);
  deepEqual(UNSURE_COLUMNS, [...SHEET_COLUMNS, 'Why unsure']);
  equal(DNC_NOTICE, DNC);
});

test('sheetRows: only confirmed_no_site on the sheet, unsure on the unsure list, the rest on neither', () => {
  const candidates = [
    cand('7655550100', { name: 'Confirmed' }),
    cand('7655550101', { name: 'Has' }),
    cand('7655550102', { name: 'Unsure One' }),
    cand('7655550103', { name: 'Unchecked' }),
  ];
  const checks = {
    7655550100: chk('confirmed_no_site', 'nothing', '2026-11-30'),
    7655550101: chk('has_site'),
    7655550102: chk('unsure', 'search was blocked'),
  };
  const { sheet, unsure } = sheetRows(candidates, checks);
  deepEqual(sheet.map((r) => r.Business), ['Confirmed']);
  deepEqual(unsure.map((r) => r.Business), ['Unsure One']);
  equal(unsure[0]['Why unsure'], 'search was blocked');
  ok(!('Why unsure' in sheet[0]));
  equal(sheet[0]['Checked on'], '2026-11-30');
  equal(sheet[0].Status, '');
  equal(sheet[0].Notes, '');
  equal(sheet[0].Phone, '(765) 555-0100');
  equal(sheet[0].Trade, 'lawn care');
  equal(sheet[0].Reviews, '10');
  equal(sheet[0].Rating, '4.5');
  equal(sheet[0]['Maps link'], 'https://maps.example/7655550100');
});

test('sheetRows: "What they have now" and a missing address', () => {
  const candidates = [
    cand('7655550100', { name: 'Nobody', address: '', reviews: '50' }),
    cand('7655550101', { name: 'Social', kind: 'social_only', website: 'https://facebook.com/social', reviews: '5' }),
  ];
  const checks = { 7655550100: chk('confirmed_no_site'), 7655550101: chk('confirmed_no_site') };
  const { sheet } = sheetRows(candidates, checks);
  equal(sheet[0]['What they have now'], 'Nothing');
  equal(sheet[0].Address, 'Service area (no street address)');
  equal(sheet[1]['What they have now'], 'https://facebook.com/social');
  equal(sheet[1].Address, '1 Main St, Delphi, IN 46923');
});

test('sheetRows: best leads first (no_site, then more reviews)', () => {
  const candidates = [
    cand('7655550100', { name: 'Few', reviews: '9' }),
    cand('7655550101', { name: 'Many', reviews: '100' }),
    cand('7655550102', { name: 'Social', kind: 'social_only', website: 'https://facebook.com/s', reviews: '900' }),
  ];
  const checks = Object.fromEntries(candidates.map((c) => [c.id, chk('confirmed_no_site')]));
  deepEqual(sheetRows(candidates, checks).sheet.map((r) => r.Business), ['Many', 'Few', 'Social']);
});

test('sheetRows carries Status and Notes forward by phone when given the earlier sheet', () => {
  const candidates = [cand('7655550100')];
  const previous = new Map([['(765) 555-0100', { Status: 'Called', Notes: 'Call back Tue' }]]);
  const { sheet } = sheetRows(candidates, { 7655550100: chk('confirmed_no_site') }, previous);
  equal(sheet[0].Status, 'Called');
  equal(sheet[0].Notes, 'Call back Tue');
});

test('updateSeen keeps earlier entries, adds every checked id, skips unchecked ones, never mutates', () => {
  const seen = { 7655550999: { name: 'Earlier', run: 'old-run', outcome: 'has_site', checkedOn: '2026-11-01' } };
  const snapshot = structuredClone(seen);
  const candidates = [cand('7655550100', { name: 'A' }), cand('7655550101', { name: 'B' }), cand('7655550102', { name: 'C' })];
  const checks = { 7655550100: chk('confirmed_no_site', 'e', '2026-12-01'), 7655550101: chk('unsure', 'e', '2026-12-01') };
  const out = updateSeen(seen, candidates, checks, 'run-1');
  deepEqual(seen, snapshot);
  deepEqual(out, {
    ...snapshot,
    7655550100: { name: 'A', run: 'run-1', outcome: 'confirmed_no_site', checkedOn: '2026-12-01' },
    7655550101: { name: 'B', run: 'run-1', outcome: 'unsure', checkedOn: '2026-12-01' },
  });
});

// --- the command line ---

function cli(ws, args = []) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, LSK_WORKSPACE: ws } });
}

function lastLine(text) {
  return text.trimEnd().split(/\r?\n/).at(-1);
}

/** A later batch of checks, saved through record-check like the friend's Claude does it. */
async function record(ws, items) {
  const batch = join(ws, 'batch.json');
  await writeFile(batch, JSON.stringify(items));
  const r = spawnSync(process.execPath, [RECORD_CLI, '--batch', batch], { encoding: 'utf8', env: { ...process.env, LSK_WORKSPACE: ws } });
  equal(r.status, 0, r.stderr);
}

/** Every entry in the run folder (a folder shows as 'folder') plus the extra files, byte for byte. */
async function snapshot(dir, extra = []) {
  const out = {};
  for (const e of readdirSync(dir, { withFileTypes: true })) out[e.name] = e.isDirectory() ? 'folder' : await readFile(join(dir, e.name));
  for (const p of extra) out[p] = existsSync(p) ? await readFile(p) : 'missing';
  return out;
}

const NO_SHEET = 'There is no call sheet yet because no business is confirmed as having no website.';
const NO_STACK = /\n\s+at /;

async function bigRun(extra = {}) {
  const w = await tempWorkspace();
  const candidates = Array.from({ length: 14 }, (_, i) => cand(`76555501${String(i).padStart(2, '0')}`, { name: `Biz ${i}`, reviews: String(100 - i) }));
  const checks = {};
  candidates.slice(0, 9).forEach((c) => { checks[c.id] = chk('confirmed_no_site'); });
  candidates.slice(9, 11).forEach((c) => { checks[c.id] = chk('unsure', 'blocked'); });
  checks[candidates[11].id] = chk('has_site');
  const dir = await makeRun(w.leads, '2026-12-01-delphi', { candidates, checks, report: { total: 120, kept: 14, dropped: {} }, ...extra });
  return { ...w, dir, candidates };
}

test('CLI: writes a BOM call sheet and an unsure list, prints the funnel, top 10, path and the DNC sentence last', async () => {
  const { ws, dir } = await bigRun();
  try {
    const r = cli(ws);
    equal(r.status, 0, r.stderr);
    const lines = r.stdout.trimEnd().split(/\r?\n/);
    ok(r.stdout.includes('Funnel: 120 places found → 14 with no website listed → 12 checked → 9 confirmed no website (2 unsure, in unsure.csv)'), r.stdout);
    equal(lastLine(r.stdout), DNC);
    ok(lines.some((l) => l === '1. Biz 0 · lawn care · (765) 555-0100 · Delphi · 100 reviews'), r.stdout);
    ok(lines.some((l) => l.startsWith('9. ')) && !lines.some((l) => l.startsWith('10. ')), r.stdout);
    const savedAt = lines.findIndex((l) => l.startsWith('✓ Saved: '));
    ok(savedAt > 0 && savedAt < lines.length - 1, r.stdout);
    equal(lines[savedAt], `✓ Saved: ${join(dir, 'call-sheet.csv')}`);
    equal(lines[savedAt + 1], `✓ Saved: ${join(dir, 'unsure.csv')}`);
    ok(!lines.some((l) => l.startsWith('Saved: ')), r.stdout);

    const text = await readFile(join(dir, 'call-sheet.csv'), 'utf8');
    ok(text.startsWith('﻿' + SHEET_COLUMNS.join(',')), text.slice(0, 120));
    equal(parseCsv(text).length, 10);
    const unsure = parseCsv(await readFile(join(dir, 'unsure.csv'), 'utf8'));
    equal(unsure.length, 3);
    deepEqual(unsure[0], UNSURE_COLUMNS);
    equal(unsure[1].at(-1), 'blocked');
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: the top 10 list stops at ten', async () => {
  const w = await tempWorkspace();
  try {
    const candidates = Array.from({ length: 12 }, (_, i) => cand(`76555502${String(i).padStart(2, '0')}`, { reviews: String(50 - i) }));
    const checks = Object.fromEntries(candidates.map((c) => [c.id, chk('confirmed_no_site')]));
    await makeRun(w.leads, '2026-12-01-delphi', { candidates, checks, report: { total: 12, kept: 12, dropped: {} } });
    const r = cli(w.ws);
    ok(r.stdout.includes('10. ') && !r.stdout.includes('11. '), r.stdout);
    ok(/12 confirmed no website\r?\n/.test(r.stdout), r.stdout); // no "(0 unsure ...)" tail
  } finally {
    await rm(w.ws, { recursive: true, force: true });
  }
});

test('CLI: records every checked lead in seen.json and keeps earlier entries', async () => {
  const { ws, leads, candidates } = await bigRun();
  try {
    await writeFile(join(leads, 'seen.json'), JSON.stringify({ 7655550188: { name: 'Earlier', run: 'old', outcome: 'has_site', checkedOn: '2026-11-01' } }));
    equal(cli(ws).status, 0);
    const seen = JSON.parse(await readFile(join(leads, 'seen.json'), 'utf8'));
    equal(Object.keys(seen).length, 13); // 12 checked + 1 earlier
    deepEqual(seen[candidates[0].id], { name: 'Biz 0', run: '2026-12-01-delphi', outcome: 'confirmed_no_site', checkedOn: '2026-12-01' });
    ok(seen['7655550188']);
    ok(!(candidates[13].id in seen));
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: running again keeps the Status and Notes typed into the sheet', async () => {
  const { ws, dir } = await bigRun();
  try {
    equal(cli(ws).status, 0);
    const path = join(dir, 'call-sheet.csv');
    const rows = parseCsv(await readFile(path, 'utf8'));
    rows[1][SHEET_COLUMNS.indexOf('Status')] = 'Called';
    rows[1][SHEET_COLUMNS.indexOf('Notes')] = 'Wants a quote, "soon"';
    const { toCsv } = await import('../scripts/lib/csv.mjs');
    await writeFile(path, toCsv(rows, { bom: true }));
    equal(cli(ws).status, 0);
    const again = parseCsv(await readFile(path, 'utf8'));
    equal(again[1][SHEET_COLUMNS.indexOf('Status')], 'Called');
    equal(again[1][SHEET_COLUMNS.indexOf('Notes')], 'Wants a quote, "soon"');
    equal(again[2][SHEET_COLUMNS.indexOf('Status')], '');
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: with no confirmed lead there is no call sheet, but unsure.csv is still written and the DNC line is last', async () => {
  const w = await tempWorkspace();
  try {
    const candidates = [cand('7655550100'), cand('7655550101'), cand('7655550102')];
    const checks = { 7655550100: chk('unsure', 'blocked'), 7655550101: chk('has_site') };
    const dir = await makeRun(w.leads, '2026-12-01-delphi', { candidates, checks, report: { total: 40, kept: 3, dropped: {} } });
    const r = cli(w.ws);
    equal(r.status, 0, r.stderr);
    ok(r.stdout.includes('Funnel: 40 places found → 3 with no website listed → 2 checked → 0 confirmed no website (1 unsure, in unsure.csv)'), r.stdout);
    ok(/no call sheet yet because no business is confirmed as having no website/.test(r.stdout), r.stdout);
    equal(lastLine(r.stdout), DNC);
    ok(!existsSync(join(dir, 'call-sheet.csv')));
    ok(existsSync(join(dir, 'unsure.csv')));
    ok(!r.stdout.includes('1. '), r.stdout);
  } finally {
    await rm(w.ws, { recursive: true, force: true });
  }
});

test('CLI: with nothing checked at all it exits 0 with the same plain line and no files', async () => {
  const w = await tempWorkspace();
  try {
    const dir = await makeRun(w.leads, '2026-12-01-delphi', { candidates: [] });
    const r = cli(w.ws);
    equal(r.status, 0, r.stderr);
    ok(/no call sheet yet/.test(r.stdout), r.stdout);
    equal(lastLine(r.stdout), DNC);
    ok(!existsSync(join(dir, 'call-sheet.csv')) && !existsSync(join(dir, 'unsure.csv')));
  } finally {
    await rm(w.ws, { recursive: true, force: true });
  }
});

test('CLI: a search that has not been filtered fails with the next step', async () => {
  const w = await tempWorkspace();
  try {
    await makeRun(w.leads, '2026-12-01-delphi', {});
    const r = cli(w.ws);
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖') && r.stderr.includes('node scripts/filter-leads.mjs'), r.stderr);
  } finally {
    await rm(w.ws, { recursive: true, force: true });
  }
});

// --- an earlier sheet: removed when its list is empty, never lost silently (F1, F2) ---

test('CLI: a call sheet whose only lead now has a website is removed, and the no-sheet line still prints', async () => {
  const w = await tempWorkspace();
  try {
    const dir = await makeRun(w.leads, '2026-12-01-delphi', {
      candidates: [cand('7655550100'), cand('7655550101')], checks: { 7655550100: chk('confirmed_no_site') }, report: { total: 30, kept: 2, dropped: {} },
    });
    equal(cli(w.ws).status, 0);
    ok(existsSync(join(dir, 'call-sheet.csv')));
    await record(w.ws, [{ id: '7655550100', outcome: 'has_site', evidence: 'found bob.example' }]);
    const r = cli(w.ws);
    equal(r.status, 0, r.stderr);
    ok(!existsSync(join(dir, 'call-sheet.csv')), 'the old call sheet still lists a business that has a website');
    ok(r.stdout.includes('→ 1 checked → 0 confirmed no website'), r.stdout);
    ok(r.stdout.includes(NO_SHEET), r.stdout);
    ok(!r.stdout.includes('Saved'), r.stdout);
    equal(lastLine(r.stdout), DNC);
  } finally {
    await rm(w.ws, { recursive: true, force: true });
  }
});

test('CLI: an unsure list whose only lead is now confirmed is removed, and its Notes move to the call sheet', async () => {
  const w = await tempWorkspace();
  try {
    const dir = await makeRun(w.leads, '2026-12-01-delphi', {
      candidates: [cand('7655550100')], checks: { 7655550100: chk('unsure', 'blocked') }, report: { total: 30, kept: 1, dropped: {} },
    });
    equal(cli(w.ws).status, 0);
    const unsurePath = join(dir, 'unsure.csv');
    const rows = parseCsv(await readFile(unsurePath, 'utf8'));
    rows[1][UNSURE_COLUMNS.indexOf('Notes')] = 'Owner is Sam';
    await writeFile(unsurePath, toCsv(rows, { bom: true }));
    await record(w.ws, [{ id: '7655550100', outcome: 'confirmed_no_site', evidence: 'nothing found' }]);
    const r = cli(w.ws);
    equal(r.status, 0, r.stderr);
    ok(!existsSync(unsurePath), 'the old unsure list still lists a confirmed business');
    const sheet = parseCsv(await readFile(join(dir, 'call-sheet.csv'), 'utf8'));
    equal(sheet.length, 2);
    equal(sheet[1][SHEET_COLUMNS.indexOf('Notes')], 'Owner is Sam');
    ok(!r.stdout.includes('unsure'), r.stdout);
    equal(lastLine(r.stdout), DNC);
  } finally {
    await rm(w.ws, { recursive: true, force: true });
  }
});

test('CLI: a sheet held open in Excel stops the run with "Close <file> in Excel", and the run can finish once it is closed', async () => {
  const w = await tempWorkspace();
  try {
    const dir = await makeRun(w.leads, '2026-12-01-delphi', {
      candidates: [cand('7655550100'), cand('7655550101')],
      checks: { 7655550100: chk('confirmed_no_site'), 7655550101: chk('unsure', 'blocked') },
      report: { total: 30, kept: 2, dropped: {} },
    });
    equal(cli(w.ws).status, 0);
    const seenPath = join(w.leads, 'seen.json');
    const sheetPath = join(dir, 'call-sheet.csv');
    const unsurePath = join(dir, 'unsure.csv');

    // Writing: unsure.csv would change, but it is open.
    await record(w.ws, [{ id: '7655550101', outcome: 'unsure', evidence: 'still blocked' }]);
    let before = await snapshot(dir, [seenPath]);
    let release = await holdOpen(unsurePath);
    let r;
    try {
      r = cli(w.ws);
    } finally {
      await release();
    }
    equal(r.status, 1, r.stdout);
    ok(r.stderr.startsWith('✖'), r.stderr);
    ok(r.stderr.endsWith('→ Close unsure.csv in Excel, then run this again.\n'), r.stderr);
    ok(!NO_STACK.test(r.stderr), r.stderr);
    deepEqual((await snapshot(dir, [seenPath]))['unsure.csv'], before['unsure.csv']);
    deepEqual((await snapshot(dir, [seenPath]))[seenPath], before[seenPath]);

    // Removing: the call sheet's only lead now has a website, but the sheet is open.
    await record(w.ws, [{ id: '7655550100', outcome: 'has_site', evidence: 'found bob.example' }]);
    before = await snapshot(dir, [seenPath]);
    release = await holdOpen(sheetPath);
    try {
      r = cli(w.ws);
    } finally {
      await release();
    }
    equal(r.status, 1, r.stdout);
    ok(r.stderr.startsWith('✖'), r.stderr);
    ok(r.stderr.endsWith('→ Close call-sheet.csv in Excel, then run this again.\n'), r.stderr);
    ok(!NO_STACK.test(r.stderr), r.stderr);
    deepEqual(await snapshot(dir, [seenPath]), before);

    // Closed: the run goes through.
    r = cli(w.ws);
    equal(r.status, 0, r.stderr);
    ok(!existsSync(sheetPath));
    equal(parseCsv(await readFile(unsurePath, 'utf8'))[1].at(-1), 'still blocked');
  } finally {
    await rm(w.ws, { recursive: true, force: true });
  }
});

test('CLI: an earlier sheet that cannot be read stops the run before anything is written', async () => {
  for (const name of ['call-sheet.csv', 'unsure.csv']) {
    const { ws, leads, dir } = await bigRun();
    try {
      const seenPath = join(leads, 'seen.json');
      await writeFile(seenPath, '{}\n');
      await mkdir(join(dir, name)); // a folder where the sheet should be cannot be read as a sheet
      const before = await snapshot(dir, [seenPath]);
      const r = cli(ws);
      equal(r.status, 1, `${name}: ${r.stdout}`);
      ok(r.stderr.startsWith('✖'), r.stderr);
      ok(r.stderr.endsWith(`→ Rename ${name} (for example to ${name.replace('.csv', '-old.csv')}) so it isn't overwritten, then run this again.\n`), r.stderr);
      ok(!NO_STACK.test(r.stderr), r.stderr);
      deepEqual(await snapshot(dir, [seenPath]), before, name);
    } finally {
      await rm(ws, { recursive: true, force: true });
    }
  }
});

test('CLI: an earlier sheet locked so it cannot even be read says to close it in Excel, and nothing is written', async () => {
  const { ws, leads, dir } = await bigRun();
  try {
    equal(cli(ws).status, 0);
    // A later check, so a run that got past the lock would change call-sheet.csv and seen.json.
    await record(ws, [{ id: '7655550113', outcome: 'confirmed_no_site', evidence: 'nothing found' }]);
    const seenPath = join(leads, 'seen.json');
    const before = await snapshot(dir, [seenPath]);
    const release = await holdOpen(join(dir, 'call-sheet.csv'), 'None');
    let r;
    try {
      r = cli(ws);
    } finally {
      await release();
    }
    equal(r.status, 1, r.stdout);
    ok(r.stderr.startsWith('✖'), r.stderr);
    ok(r.stderr.endsWith('→ Close call-sheet.csv in Excel, then run this again.\n'), r.stderr);
    ok(!NO_STACK.test(r.stderr), r.stderr);
    deepEqual(await snapshot(dir, [seenPath]), before);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});
