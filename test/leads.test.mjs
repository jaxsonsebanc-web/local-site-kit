import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { findLeads, isStale, leadFacts, listRunDirs, loadRun, nextUnchecked } from '../scripts/lib/leads.mjs';
import { cand, makeRun, tempWorkspace } from './fixtures/make-run.mjs';

const CLI = resolve(import.meta.dirname, '../scripts/lead-info.mjs');

function rawRow(id, o = {}) {
  return {
    title: `Biz ${id}`, category: 'Lawn care service', address: '1 Main St, Delphi, IN 46923',
    complete_address: '{"city":"Delphi","state":"IN"}', open_hours: '{"Monday":["8 AM-5 PM"]}',
    phone: `(${id.slice(0, 3)}) ${id.slice(3, 6)}-${id.slice(6)}`, website: '', review_count: '10', review_rating: '4.5',
    reviews_per_rating: '{"1":0,"5":9}', user_reviews: '[{"Name":"A","Description":"Great"}]', about: '[]',
    descriptions: 'Mows lawns.', images: '[{"title":"All","image":"https://img.example/1.jpg"}]',
    thumbnail: 'https://img.example/t.jpg', link: `https://maps.example/${id}`, price_range: '$$', cid: id, ...o,
  };
}

test('nextUnchecked: no_site first, then reviews high to low (numerically), then name; checked ids left out', () => {
  const candidates = [
    cand('7655550100', { name: 'Zed', kind: 'social_only', website: 'https://facebook.com/zed', reviews: '500' }),
    cand('7655550101', { name: 'Nine', reviews: '9' }),
    cand('7655550102', { name: 'Hundred', reviews: '100' }),
    cand('7655550103', { name: 'Bee', reviews: '9' }),
    cand('7655550104', { name: 'Done', reviews: '900' }),
  ];
  const checks = { 7655550104: { outcome: 'has_site', evidence: 'x', checkedOn: '2026-12-01' } };
  deepEqual(nextUnchecked(candidates, checks, 10).map((c) => c.name), ['Hundred', 'Bee', 'Nine', 'Zed']);
  deepEqual(nextUnchecked(candidates, checks, 2).map((c) => c.name), ['Hundred', 'Bee']);
  deepEqual(nextUnchecked([], {}, 3), []);
});

test('isStale: older than 14 days is stale, exactly 14 is not', () => {
  equal(isStale('2026-11-16', '2026-12-01'), true);
  equal(isStale('2026-11-17', '2026-12-01'), false);
  equal(isStale('2026-12-01', '2026-12-01'), false);
  equal(isStale('2026-11-01', '2026-12-01', 30), false);
  equal(isStale('', '2026-12-01'), true);
});

test('loadRun reads candidates, checks, raw rows by phone and the filter report', async () => {
  const { ws, leads } = await tempWorkspace();
  try {
    const dir = await makeRun(leads, '2026-12-01-delphi', {
      candidates: [cand('7655550100')],
      raw: [rawRow('7655550100'), rawRow('7655550199', { title: 'Other' })],
      report: { total: 5, kept: 1, dropped: {} },
      checks: { 7655550100: { outcome: 'unsure', evidence: 'e', checkedOn: '2026-12-01' } },
    });
    const run = loadRun(dir);
    equal(run.runId, '2026-12-01-delphi');
    equal(run.candidates.length, 1);
    equal(run.checks['7655550100'].outcome, 'unsure');
    equal(run.raw.get('7655550100').title, 'Biz 7655550100');
    equal(run.report.total, 5);
    const bare = loadRun(await makeRun(leads, 'bare', { candidates: [] }));
    deepEqual(bare.candidates, []);
    equal(bare.report, null);
    equal(bare.raw.size, 0);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

async function twoRuns() {
  const w = await tempWorkspace();
  const old = await makeRun(w.leads, '2026-11-20-delphi', {
    createdAt: '2026-11-20T10:00:00.000Z',
    candidates: [cand('7655550100', { name: "Bob's Lawn Care LLC" }), cand('7655550101', { name: 'Green Lawn Pros' })],
    raw: [rawRow('7655550100')],
  });
  const fresh = await makeRun(w.leads, '2026-12-01-flora', {
    createdAt: '2026-12-01T10:00:00.000Z',
    candidates: [cand('7655550100', { name: "Bob's Lawn Care", town: 'Flora' }), cand('7655550102', { name: 'Tree Guys' })],
    raw: [rawRow('7655550100', { title: 'newer raw' })],
    checks: { 7655550100: { outcome: 'confirmed_no_site', evidence: 'none', checkedOn: '2026-12-01' } },
  });
  return { ...w, old, fresh };
}

test('findLeads: a phone (any formatting) or a name finds one lead, and the newest run wins per id', async () => {
  const { ws, old, fresh } = await twoRuns();
  try {
    let m = findLeads('765-555-0100', [old, fresh]);
    equal(m.length, 1);
    equal(m[0].runId, '2026-12-01-flora');
    equal(m[0].candidate.town, 'Flora');
    equal(m[0].check.outcome, 'confirmed_no_site');
    m = findLeads('bobs lawn', [fresh, old]);
    equal(m.length, 1);
    equal(m[0].runId, '2026-12-01-flora');
    equal(findLeads('555-0102', [old, fresh]).length, 1);
    equal(findLeads('+1 (765) 555-0102', [old, fresh]).length, 1);
    equal(findLeads('Tree Guys', [old, fresh]).length, 1);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('findLeads: a shared word finds several leads, nothing matches nothing, a blank query matches nothing', async () => {
  const { ws, old, fresh } = await twoRuns();
  try {
    equal(findLeads('lawn', [old, fresh]).length, 2);
    equal(findLeads('plumber', [old, fresh]).length, 0);
    equal(findLeads('', [old, fresh]).length, 0);
    equal(findLeads('   ', [old, fresh]).length, 0);
    equal(findLeads('123456', [old, fresh]).length, 0); // fewer than 7 digits is not a phone
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('leadFacts returns the candidate, check, run and parsed raw fields', async () => {
  const { ws, old, fresh } = await twoRuns();
  try {
    const [match] = findLeads('7655550100', [old, fresh]);
    const facts = leadFacts(match);
    deepEqual(Object.keys(facts), ['candidate', 'check', 'runId', 'raw']);
    equal(facts.raw.title, 'newer raw');
    deepEqual(facts.raw.open_hours, { Monday: ['8 AM-5 PM'] });
    deepEqual(facts.raw.complete_address, { city: 'Delphi', state: 'IN' });
    deepEqual(facts.raw.reviews_per_rating, { 1: 0, 5: 9 });
    equal(facts.raw.user_reviews[0].Description, 'Great');
    equal(facts.raw.descriptions, 'Mows lawns.');
    equal(facts.raw.price_range, '$$');
    ok(!('cid' in facts.raw) && !('status' in facts.raw));
    // A lead whose raw row is gone has raw null.
    const [noRaw] = findLeads('7655550102', [old, fresh]);
    equal(leadFacts(noRaw).raw, null);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('listRunDirs lists only folders that have a candidates.csv', async () => {
  const { ws, leads, old } = await twoRuns();
  try {
    await makeRun(leads, '2026-12-02-unfiltered', {});
    const dirs = listRunDirs(leads);
    equal(dirs.length, 2);
    ok(dirs.includes(old));
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

// --- the command line ---

function cli(ws, args) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, LSK_WORKSPACE: ws } });
}

test('CLI --next prints a JSON array of the next unchecked leads from the newest finished run', async () => {
  const { ws, leads } = await tempWorkspace();
  try {
    await makeRun(leads, '2026-12-01-old', { createdAt: '2026-12-01T08:00:00.000Z', candidates: [cand('7655550109', { name: 'Old Run Biz' })] });
    await makeRun(leads, '2026-12-01-delphi', {
      createdAt: '2026-12-01T09:00:00.000Z',
      candidates: [cand('7655550100', { name: 'A', reviews: '5' }), cand('7655550101', { name: 'B', reviews: '50' }), cand('7655550102', { name: 'C' })],
      checks: { 7655550102: { outcome: 'has_site', evidence: 'x', checkedOn: '2026-12-01' } },
    });
    await makeRun(leads, '2026-12-01-failed', { createdAt: '2026-12-01T11:00:00.000Z', status: 'failed' });
    const r = cli(ws, ['--next', '5']);
    equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    deepEqual(out.map((o) => o.name), ['B', 'A']);
    deepEqual(Object.keys(out[0]), ['id', 'name', 'trade', 'town', 'state', 'phone', 'website', 'kind', 'reviews']);
    equal(out[0].reviews, 50);
    equal(out[0].phone, '(765) 555-0101');
    const one = JSON.parse(cli(ws, ['--next', '1']).stdout);
    equal(one.length, 1);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI --next with a header-only candidates.csv prints [] and exits 0', async () => {
  const { ws, leads } = await tempWorkspace();
  try {
    await makeRun(leads, '2026-12-01-delphi', { candidates: [] });
    const r = cli(ws, ['--next', '3']);
    equal(r.status, 0, r.stderr);
    deepEqual(JSON.parse(r.stdout), []);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: no finished search, or a search not yet filtered, fails with the next step', async () => {
  const { ws, leads } = await tempWorkspace();
  try {
    let r = cli(ws, ['--next', '3']);
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖') && r.stderr.includes('search first'), r.stderr);
    const dir = await makeRun(leads, '2026-12-01-delphi', {});
    for (const args of [['--next', '3'], ['--next', '3', dir]]) {
      r = cli(ws, args);
      equal(r.status, 1);
      ok(r.stderr.includes('node scripts/filter-leads.mjs'), r.stderr);
    }
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: bad or missing arguments fail plainly', async () => {
  const { ws } = await tempWorkspace();
  try {
    for (const args of [[], ['--next', 'abc'], ['--next', '0'], ['--next', '3', '--find', 'x']]) {
      const r = cli(ws, args);
      equal(r.status, 1, args.join(' '));
      ok(r.stderr.startsWith('✖') && r.stderr.includes('→'), r.stderr);
    }
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: a damaged checks.json fails plainly and names the file to move, for --next and for --find over every run', async () => {
  const { ws, old } = await twoRuns();
  try {
    const damaged = join(old, 'checks.json');
    await writeFile(damaged, '{nope');
    const expected = `✖ The saved checks for this search are damaged and cannot be read.\n→ Move ${damaged} somewhere else, then run this again.\n`;
    // 'tree guys' is only in the newer run; the damaged older run still has to be read to search every run.
    for (const args of [['--find', 'tree guys'], ['--next', '3', old]]) {
      const r = cli(ws, args);
      equal(r.status, 1, args.join(' '));
      equal(r.stderr, expected, args.join(' '));
    }
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI --find: one match prints the facts plus stale; none exits 1; several exit 2', async () => {
  const { ws, leads } = await twoRuns();
  try {
    await makeRun(leads, '2026-11-01-old', {
      createdAt: '2026-11-01T00:00:00.000Z', candidates: [cand('7655550150', { name: 'Stale Co' })],
      checks: { 7655550150: { outcome: 'has_site', evidence: 'x', checkedOn: '2026-11-01' } },
    });
    let r = cli(ws, ['--find', '765-555-0100']);
    equal(r.status, 0, r.stderr);
    let out = JSON.parse(r.stdout);
    equal(out.runId, '2026-12-01-flora');
    equal(out.candidate.id, '7655550100');
    equal(out.stale, false);
    ok('raw' in out);
    r = cli(ws, ['--find', 'stale co']);
    equal(JSON.parse(r.stdout).stale, true);
    r = cli(ws, ['--find', 'tree guys']);
    equal(JSON.parse(r.stdout).stale, false); // never checked is not stale

    r = cli(ws, ['--find', 'plumber']);
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖') && r.stderr.includes('→'), r.stderr);

    r = cli(ws, ['--find', 'lawn']);
    equal(r.status, 2);
    out = JSON.parse(r.stdout);
    equal(out.length, 2);
    deepEqual(Object.keys(out[0]), ['id', 'name', 'town', 'runId']);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});
