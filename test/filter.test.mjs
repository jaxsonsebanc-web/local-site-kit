import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseCsv } from '../scripts/lib/csv.mjs';
import {
  chainKey, classifyWebsite, filterLeads, isChain, nameTownKey, normalizeName, stateOf, townOf,
} from '../scripts/lib/filter.mjs';

const H = new Set(['facebook.com', 'yelp.com']);
const CHAINS = ['great clips', 'jiffy lube', 'lowe\'s', 'the maids', 'u-haul'];
const FILTER_CLI = resolve(import.meta.dirname, '../scripts/filter-leads.mjs');
const RAW_MINI = join(import.meta.dirname, 'fixtures', 'raw-mini.csv');

const HEADER = 'input_id,link,title,category,address,open_hours,popular_times,website,phone,plus_code,review_count,review_rating,reviews_per_rating,latitude,longitude,cid,status,descriptions,reviews_link,thumbnail,timezone,price_range,data_id,street_view_url,place_id,images,reservations,order_online,menu,owner,complete_address,credit_cards_accepted,about,user_reviews,user_reviews_extended,emails,review_collection'.split(',');

let counter = 0;
/** A full gosom row. Every field has a default so each test only names what it cares about. */
function row(o = {}) {
  counter++;
  const city = o.city ?? 'Delphi';
  return {
    ...Object.fromEntries(HEADER.map((h) => [h, ''])),
    input_id: 'tree-service|delphi',
    link: `https://www.google.com/maps/place/x${counter}`,
    title: `Business ${counter}`,
    category: 'Tree service',
    address: `1 Main St, ${city}, IN 46923`,
    phone: `(765) 555-${String(1000 + counter)}`,
    review_count: '5',
    review_rating: '4.5',
    cid: String(counter),
    complete_address: JSON.stringify({ city, state: 'IN' }),
    ...o,
  };
}

function ctx(extra = {}) {
  return {
    places: new Map([['delphi', { town: 'Delphi', state: 'IN' }], ['flora', { town: 'Flora', state: 'IN' }]]),
    tradeLabels: new Map([['tree-service', 'tree service'], ['barber-shop', 'barber shop']]),
    hosts: H,
    chains: CHAINS,
    seen: {},
    skip: { phones: new Set(), nameTown: new Set() },
    runId: '2026-12-01-delphi',
    ...extra,
  };
}

function names(candidates) {
  return candidates.map((c) => c.name);
}

test('classifyWebsite tells no site, social page and own site apart', () => {
  equal(classifyWebsite('', H), 'no_site');
  equal(classifyWebsite('   ', H), 'no_site');
  equal(classifyWebsite('https://www.facebook.com/joes', H), 'social_only');
  equal(classifyWebsite('http://m.facebook.com/x', H), 'social_only');
  equal(classifyWebsite('facebook.com/joes', H), 'social_only');
  equal(classifyWebsite('HTTPS://WWW.FACEBOOK.COM:443/joes?x=1', H), 'social_only');
  equal(classifyWebsite('https://joestree.com', H), 'has_site');
  equal(classifyWebsite('https://notfacebook.com', H), 'has_site');
  equal(classifyWebsite('https://facebook.com.joestree.com', H), 'has_site');
});

test('stateOf reads the address, then complete_address (full name or code)', () => {
  equal(stateOf(row({ address: '12 Oak St, Nashville, TN 37201-1234' })), 'TN');
  equal(stateOf(row({ address: '', complete_address: '' })), null);
  equal(stateOf(row({ address: 'Main St, Nashville', complete_address: '{"state":"Tennessee"}' })), 'TN');
  equal(stateOf(row({ address: 'Main St', complete_address: '{"state":"District of Columbia"}' })), 'DC');
  equal(stateOf(row({ address: 'Main St', complete_address: '{"state":"IN"}' })), 'IN');
  equal(stateOf(row({ address: 'Main St', complete_address: '{"state":"Ontario"}' })), null);
  equal(stateOf(row({ address: 'Main St', complete_address: 'not json' })), null);
});

test('townOf prefers complete_address.city, then the address, then the fallback', () => {
  equal(townOf(row({ complete_address: '{"city":"Flora"}' }), 'X'), 'Flora');
  equal(townOf(row({ address: '1 Main St, Camden, IN 46917', complete_address: '' }), 'X'), 'Camden');
  equal(townOf(row({ address: '', complete_address: '' }), 'X'), 'X');
});

test('normalizeName and chainKey', () => {
  equal(normalizeName("Bob's Lawn Care LLC"), 'bobs lawn care');
  equal(normalizeName('The Café & Co.'), 'cafe and');
  equal(normalizeName('Smith Bros. Inc'), 'smith bros');
  equal(normalizeName('A-1 Tree/Stump  Service'), 'a 1 tree stump service');
  equal(chainKey('The Maids LLC'), 'the maids llc');
  equal(chainKey("Lowe's"), 'lowes');
});

test('isChain matches whole words only', () => {
  ok(isChain('Great Clips', CHAINS));
  ok(isChain('Jiffy Lube #1234', CHAINS));
  ok(isChain('Lowes Home Improvement', CHAINS));
  ok(isChain('U-Haul Neighborhood Dealer', CHAINS));
  ok(!isChain("Clipper's Barber Shop", CHAINS));
  ok(!isChain('AAA Towing', CHAINS));
  ok(!isChain('Great Clipsmith', CHAINS));
});

test('nameTownKey ignores case, punctuation and LLC', () => {
  equal(nameTownKey("Joe's Tree Service LLC", 'Delphi'), 'joes tree service|delphi');
  equal(nameTownKey("Bob's Lawn Care LLC", 'New Haven'), nameTownKey('Bobs Lawn Care', 'new haven'));
});

test('closed places are dropped', () => {
  const { candidates, report } = filterLeads(
    [row({ status: 'Permanently closed' }), row({ status: 'Temporarily closed' }), row({ status: 'OPERATIONAL' })],
    ctx(),
  );
  equal(report.dropped.closed, 2);
  equal(candidates.length, 1);
});

test('places with no usable phone or a toll-free one are dropped', () => {
  const { candidates, report } = filterLeads(
    [row({ phone: '' }), row({ phone: '555-1234' }), row({ phone: '(888) 555-0100' })],
    ctx(),
  );
  equal(report.dropped.no_phone, 2);
  equal(report.dropped.toll_free, 1);
  equal(candidates.length, 0);
});

test('places in another state are dropped; unknown state is kept', () => {
  const { candidates, report } = filterLeads(
    [
      row({ title: 'A', address: '12 Oak St, Nashville, TN 37201' }),
      row({ title: 'B', address: '', complete_address: '' }),
      row({ title: 'C', address: '5 Elm St, Delphi, IN 46923' }),
      row({ title: 'D', address: 'Main St, Nashville', complete_address: '{"state":"Tennessee"}' }),
    ],
    ctx(),
  );
  equal(report.dropped.out_of_state, 2);
  deepEqual(names(candidates).sort(), ['B', 'C']);
});

test('the same phone twice keeps the listing with more reviews', () => {
  const { candidates, report } = filterLeads(
    [
      row({ title: 'Joe', phone: '(765) 555-0100', review_count: '3' }),
      row({ title: 'Joe Tree', phone: '765-555-0100', review_count: '40' }),
    ],
    ctx(),
  );
  equal(candidates.length, 1);
  equal(candidates[0].reviews, '40');
  equal(report.dropped.duplicate, 1);
});

test('the same name in the same town is one business; another town is not', () => {
  const { candidates, report } = filterLeads(
    [
      row({ title: "Bob's Lawn Care LLC", city: 'Delphi' }),
      row({ title: 'Bobs Lawn Care', city: 'Delphi' }),
      row({ title: 'Bobs Lawn Care', city: 'Flora' }),
    ],
    ctx(),
  );
  equal(candidates.length, 2);
  equal(report.dropped.duplicate, 1);
  deepEqual(candidates.map((c) => c.town).sort(), ['Delphi', 'Flora']);
});

test('a listing dropped as a duplicate still marks its other key, so a third listing cannot slip through', () => {
  // Same phone, different name: the second listing's name must still count.
  const byPhone = filterLeads(
    [
      row({ title: 'Oak Tree Care', phone: '(765) 555-0110', review_count: '50' }),
      row({ title: 'Oak Tree Care and Stump Grinding', phone: '(765) 555-0110', review_count: '10' }),
      row({ title: 'Oak Tree Care and Stump Grinding', phone: '(765) 555-0111', review_count: '5' }),
    ],
    ctx(),
  );
  deepEqual(names(byPhone.candidates), ['Oak Tree Care']);
  equal(byPhone.report.dropped.duplicate, 2);

  // Same name, different phone: the second listing's phone must still count.
  const byName = filterLeads(
    [
      row({ title: 'Maple Mowing', phone: '(765) 555-0120', review_count: '50' }),
      row({ title: 'Maple Mowing', phone: '(765) 555-0121', review_count: '10' }),
      row({ title: 'Maple Mowing Services', phone: '(765) 555-0121', review_count: '5' }),
    ],
    ctx(),
  );
  deepEqual(names(byName.candidates), ['Maple Mowing']);
  equal(byName.report.dropped.duplicate, 2);
});

test('names with no Latin letters are not all treated as one business', () => {
  const { candidates } = filterLeads([row({ title: '花店' }), row({ title: '木匠' }), row({ title: '!!!' }), row({ title: '???' })], ctx());
  equal(candidates.length, 4);
});

test('seen businesses from an earlier run are dropped; the same run is kept', () => {
  const { candidates, report } = filterLeads(
    [row({ phone: '(765) 555-0101' }), row({ phone: '(765) 555-0102' })],
    ctx({ seen: { 7655550101: { run: '2026-11-20-delphi' }, 7655550102: { run: '2026-12-01-delphi' } } }),
  );
  equal(report.dropped.seen, 1);
  deepEqual(candidates.map((c) => c.id), ['7655550102']);
});

test('the skip list drops by phone and by name and town', () => {
  const { candidates, report } = filterLeads(
    [
      row({ phone: '(765) 555-0103' }),
      row({ title: "Joe's Tree Service" }),
      row({ title: 'Keep Me' }),
    ],
    ctx({ skip: { phones: new Set(['7655550103']), nameTown: new Set([nameTownKey("Joe's Tree Service", 'Delphi')]) } }),
  );
  equal(report.dropped.skip_list, 2);
  deepEqual(names(candidates), ['Keep Me']);
});

test('chains are dropped; look-alikes are kept', () => {
  const { candidates, report } = filterLeads(
    [row({ title: 'Great Clips' }), row({ title: 'Jiffy Lube #1234' }), row({ title: "Clipper's Barber Shop" }), row({ title: 'AAA Towing' })],
    ctx(),
  );
  equal(report.dropped.chain, 2);
  deepEqual(names(candidates).sort(), ['AAA Towing', "Clipper's Barber Shop"]);
});

test('places with their own website are dropped; social pages are kept with their kind', () => {
  const { candidates, report } = filterLeads(
    [
      row({ title: 'Own', website: 'https://joestree.com' }),
      row({ title: 'Social', website: 'https://www.facebook.com/joes' }),
      row({ title: 'None', website: '' }),
    ],
    ctx(),
  );
  equal(report.dropped.has_site, 1);
  deepEqual(candidates.map((c) => [c.name, c.kind]).sort(), [['None', 'no_site'], ['Social', 'social_only']]);
});

test('a candidate carries the fields the next step needs', () => {
  const r = row({
    title: ' Joe Tree ', phone: '+1 (765) 555-0100', input_id: 'tree-service|delphi', review_rating: '4.8',
    review_count: '12', cid: '99', link: 'https://maps.example/joe', category: 'Tree service',
    complete_address: JSON.stringify({ city: 'Delphi', state: 'IN' }),
  });
  const { candidates } = filterLeads([r], ctx());
  deepEqual(candidates[0], {
    id: '7655550100', name: 'Joe Tree', category: 'Tree service', phone: '(765) 555-0100', town: 'Delphi', state: 'IN',
    address: r.address, rating: '4.8', reviews: '12', website: '', kind: 'no_site', mapsLink: 'https://maps.example/joe',
    cid: '99', trade: 'tree service',
  });
});

test('a row the scraper did not tag still works', () => {
  const { candidates } = filterLeads([row({ input_id: '', address: '', complete_address: '' })], ctx());
  equal(candidates.length, 1);
  equal(candidates[0].trade, 'Tree service');
  equal(candidates[0].state, '');
});

test('the report adds up: total === kept + every drop', () => {
  const rows = [
    row({ status: 'Permanently closed' }),
    row({ phone: '' }),
    row({ phone: '(800) 555-0100' }),
    row({ address: '1 A St, Nashville, TN 37201' }),
    row({ title: 'Great Clips' }),
    row({ website: 'https://own.com' }),
    row({ phone: '(765) 555-0103' }),
    row({ phone: '(765) 555-0101' }),
    row({ phone: '(765) 555-0104', title: 'Twin' }),
    row({ phone: '(765) 555-0105', title: 'Twin' }),
    row({ title: 'Fine' }),
  ];
  const { report } = filterLeads(rows, ctx({
    seen: { 7655550101: { run: 'older' } },
    skip: { phones: new Set(['7655550103']), nameTown: new Set() },
  }));
  equal(report.total, rows.length);
  equal(report.total, report.kept + Object.values(report.dropped).reduce((a, b) => a + b, 0));
  deepEqual(report.dropped, {
    closed: 1, no_phone: 1, toll_free: 1, out_of_state: 1, chain: 1, has_site: 1, skip_list: 1, seen: 1, duplicate: 1,
  });
});

test('the data files hold the right shapes', () => {
  const read = (n) => JSON.parse(readFileSync(join(import.meta.dirname, '..', 'data', n), 'utf8'));
  const trades = read('trades.json');
  equal(trades.length, 27);
  ok(trades.every((t) => typeof t === 'string'));
  const chains = read('chains.json');
  ok(chains.includes('great clips') && chains.includes('u-haul'));
  ok(!chains.includes('aaa') && !chains.includes('regis'));
  const hosts = read('social-hosts.json');
  deepEqual(hosts, [...new Set(hosts)].sort());
  ok(hosts.includes('facebook.com') && hosts.includes('yelp.com'));
  ok(hosts.every((h) => /^[a-z0-9.-]+$/.test(h)));
});

// --- the command line ---

async function workspace() {
  const ws = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  const leads = join(ws, 'leads');
  await mkdir(leads, { recursive: true });
  return { ws, leads };
}

async function makeRun(leads, name, meta, rawText = readFileSync(RAW_MINI, 'utf8')) {
  const dir = join(leads, name);
  await mkdir(dir);
  const run = {
    createdAt: '2026-12-01T10:00:00.000Z', runId: name,
    places: [{ town: 'Delphi', state: 'IN', slug: 'delphi' }],
    trades: [{ label: 'tree service', slug: 'tree-service' }],
    depth: 1, scraperVersion: 'v1', ...meta,
  };
  await writeFile(join(dir, 'run.json'), JSON.stringify(run));
  if (rawText !== null) await writeFile(join(dir, 'raw.csv'), rawText);
  return dir;
}

function cli(ws, args = []) {
  return spawnSync(process.execPath, [FILTER_CLI, ...args], { encoding: 'utf8', env: { ...process.env, LSK_WORKSPACE: ws } });
}

test('CLI: with no argument it filters the newest finished run and says which', async () => {
  const { ws, leads } = await workspace();
  try {
    await makeRun(leads, '2026-12-01-delphi', { status: 'done', rows: 3, createdAt: '2026-12-01T10:00:00.000Z' });
    await makeRun(leads, '2026-12-01-delphi-2', { status: 'failed', createdAt: '2026-12-01T11:00:00.000Z' });
    const r = cli(ws);
    equal(r.status, 0, r.stderr);
    ok(r.stdout.includes('2026-12-01-delphi'), r.stdout);
    ok(!r.stdout.includes('delphi-2'), r.stdout);
    ok(/✓ 3 places → 2 with no website of their own \(dropped: 1 has a website\)/.test(r.stdout), r.stdout);
    const csv = parseCsv(await readFile(join(leads, '2026-12-01-delphi', 'candidates.csv'), 'utf8'));
    equal(csv.length, 3);
    deepEqual(csv[0], ['id', 'name', 'category', 'phone', 'town', 'state', 'address', 'rating', 'reviews', 'website', 'kind', 'mapsLink', 'cid', 'trade']);
    deepEqual(csv.slice(1).map((c) => c[10]).sort(), ['no_site', 'social_only']);
    ok(csv.slice(1).every((c) => c[13] === 'tree service' && c[5] === 'IN'));
    const report = JSON.parse(await readFile(join(leads, '2026-12-01-delphi', 'filter-report.json'), 'utf8'));
    equal(report.total, 3);
    equal(report.kept, 2);
    equal(report.dropped.has_site, 1);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: the skip list and seen.json are honoured, and the run is not left unfinished', async () => {
  const { ws, leads } = await workspace();
  try {
    const dir = await makeRun(leads, '2026-12-01-delphi', { status: 'done', rows: 3 });
    await writeFile(join(ws, 'skip-list.csv'), 'phone,name,town\r\n(555) 555-0102,,\r\n');
    await writeFile(join(leads, 'seen.json'), JSON.stringify({ 5555550103: { name: 'x', run: 'older', outcome: 'called', checkedOn: '2026-11-01' } }));
    const r = cli(ws, [dir]);
    equal(r.status, 0, r.stderr);
    ok(r.stdout.includes('None of these places are missing a website. Try other towns: /find-leads <town> <state>'), r.stdout);
    const report = JSON.parse(await readFile(join(dir, 'filter-report.json'), 'utf8'));
    equal(report.kept, 0);
    equal(report.dropped.skip_list, 1);
    equal(report.dropped.seen, 1);
    equal(report.dropped.has_site, 1);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: an explicit run that did not finish is refused and writes nothing', async () => {
  const { ws, leads } = await workspace();
  try {
    const dir = await makeRun(leads, '2026-12-01-delphi', { status: 'failed' });
    const noStatus = await makeRun(leads, '2026-12-01-delphi-2', {});
    for (const d of [dir, noStatus]) {
      const r = cli(ws, [d]);
      equal(r.status, 1);
      ok(r.stderr.startsWith('✖ '), r.stderr);
      ok(r.stderr.includes('→ '), r.stderr);
      ok(!/Error|at \w+/.test(r.stderr), r.stderr);
      const files = await import('node:fs').then((m) => m.readdirSync(d));
      ok(!files.includes('candidates.csv') && !files.includes('filter-report.json'), files.join());
    }
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: no finished run at all says to run the search first', async () => {
  const { ws, leads } = await workspace();
  try {
    await makeRun(leads, '2026-12-01-delphi', { status: 'running' });
    const r = cli(ws);
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖ '), r.stderr);
    ok(/→ .*find-leads/.test(r.stderr), r.stderr);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: a missing folder or raw.csv fails in plain words', async () => {
  const { ws, leads } = await workspace();
  try {
    let r = cli(ws, [join(leads, 'nope')]);
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖ ') && r.stderr.includes('→ '), r.stderr);
    const dir = await makeRun(leads, '2026-12-01-delphi', { status: 'done', rows: 1 }, null);
    r = cli(ws, [dir]);
    equal(r.status, 1);
    ok(r.stderr.startsWith('✖ ') && r.stderr.includes('→ '), r.stderr);
    ok(!/Error|ENOENT/.test(r.stderr), r.stderr);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
});

test('CLI: started through a junction to the kit, it still runs and fails in plain words', async () => {
  const holder = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  const ws = join(holder, 'workspace'); // empty: no search yet
  const link = join(holder, 'kit');
  try {
    await mkdir(ws);
    symlinkSync(resolve(import.meta.dirname, '..'), link, 'junction');
    const r = spawnSync(process.execPath, [join(link, 'scripts', 'filter-leads.mjs')], {
      encoding: 'utf8', env: { ...process.env, LSK_WORKSPACE: ws },
    });
    equal(r.status, 1, `exit ${r.status}, stdout ${JSON.stringify(r.stdout)}, stderr ${JSON.stringify(r.stderr)}`);
    ok(r.stderr.startsWith('✖ There is no finished search to look through yet.'), r.stderr);
    ok(/→ .*find-leads/.test(r.stderr), r.stderr);
  } finally {
    // Remove the junction itself first, so cleanup never reaches the kit it points at.
    try {
      unlinkSync(link);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    await rm(holder, { recursive: true, force: true });
  }
});
