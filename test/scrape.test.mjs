import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { buildQueries, etaMinutes, parseInputId, scraperArgs } from '../scripts/lib/queries.mjs';
import { run } from '../scripts/lib/run.mjs';
import { tradeLabels } from '../scripts/lib/scraper.mjs';
import { plural, shown } from '../scripts/scrape.mjs';

const SCRIPT = join(import.meta.dirname, '..', 'scripts', 'scrape.mjs');
const FAKE = join(import.meta.dirname, 'fixtures', 'fake-scraper.mjs');

test('buildQueries tags every trade x town with its slugs', () => {
  const q = buildQueries({
    trades: ['tree service', 'barber shop'],
    places: [
      { town: 'Delphi', state: 'IN' },
      { town: 'West Lafayette', state: 'IN' },
    ],
  });
  equal(q.length, 4);
  equal(q[0], 'tree service in Delphi, IN #!# tree-service|delphi');
  ok(q.includes('barber shop in West Lafayette, IN #!# barber-shop|west-lafayette'));
});

test('parseInputId reads a tag and rejects anything else', () => {
  deepEqual(parseInputId('tree-service|west-lafayette'), { tradeSlug: 'tree-service', townSlug: 'west-lafayette' });
  equal(parseInputId('3f2a-uuid'), null);
  equal(parseInputId(''), null);
  equal(parseInputId(undefined), null);
});

test('etaMinutes is at least one minute and grows with queries and depth', () => {
  equal(etaMinutes(108, 1), 18);
  equal(etaMinutes(1, 1), 1);
  equal(etaMinutes(108, 2), 36);
});

test('plural puts the word in the right form for the count', () => {
  equal(plural(1, 'town'), '1 town');
  equal(plural(3, 'town'), '3 towns');
  equal(plural(0, 'place'), '0 places');
  equal(plural(1, 'search', 'searches'), '1 search');
  equal(plural(4, 'search', 'searches'), '4 searches');
});

test('tradeLabels reads a list of trades and refuses anything that is not a list', () => {
  deepEqual(tradeLabels('["barber shop", {"label": "tree service"}, 7, null, " "]'), ['barber shop', 'tree service']);
  deepEqual(tradeLabels('[]'), []);
  equal(tradeLabels('{"trades": ["barber shop"]}'), null);
  equal(tradeLabels('"barber shop"'), null);
  equal(tradeLabels('null'), null);
  equal(tradeLabels('not json'), null);
});

test('scraperArgs builds the exact scraper command line', () => {
  deepEqual(scraperArgs({ queriesPath: 'q.txt', resultsPath: 'r.csv', depth: 2, concurrency: 3 }), [
    '-input', 'q.txt', '-results', 'r.csv', '-depth', '2', '-c', '3', '-exit-on-inactivity', '3m', '-lang', 'en',
  ]);
});

// A workspace whose name has a space and an accent, like a real Windows user folder can.
async function withWorkspace(config, fn) {
  const ws = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    if (config) await writeFile(join(ws, 'config.json'), JSON.stringify(config));
    return await fn(ws);
  } finally {
    await rm(ws, { recursive: true, force: true });
  }
}

async function runMeta(dir) {
  return JSON.parse(await readFile(join(dir, 'run.json'), 'utf8'));
}

function scrape(ws, args, env = {}) {
  const base = { ...process.env, LSK_WORKSPACE: ws, LSK_SCRAPER: FAKE };
  delete base.FAKE_MODE;
  return run(process.execPath, [SCRIPT, ...args], { env: { ...base, ...env } });
}

const CONFIG = {
  homeTown: 'Delphi',
  state: 'IN',
  nearbyTowns: [
    { town: 'Flora', state: 'IN' },
    { town: 'Camden', state: 'IN' },
    { town: 'Rossville', state: 'IN' },
    { town: 'Burlington', state: 'IN' },
  ],
  partnerGithub: '',
};

async function onlyRunDir(ws) {
  const names = await readdir(join(ws, 'leads'));
  equal(names.length, 1);
  return join(ws, 'leads', names[0]);
}

async function queryLines(dir) {
  return (await readFile(join(dir, 'queries.txt'), 'utf8')).trim().split(/\r?\n/);
}

test('scrape saves raw.csv, queries.txt and run.json in a new run folder', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--trades', 'tree service']);
    equal(r.code, 0, r.stderr);
    ok(r.stdout.includes('✓ 3 places saved'), r.stdout);
    ok(r.stdout.includes('Searching 4 towns × 1 trade (4 searches). This takes about 1 minute.'), r.stdout);
    ok(r.stdout.includes('Next: node scripts/filter-leads.mjs'), r.stdout);
    const dir = await onlyRunDir(ws);
    const files = await readdir(dir);
    for (const f of ['raw.csv', 'queries.txt', 'run.json', 'scrape.log']) ok(files.includes(f), `missing ${f}`);
    // Home plus the first 3 nearby towns, one line each.
    deepEqual(await queryLines(dir), [
      'tree service in Delphi, IN #!# tree-service|delphi',
      'tree service in Flora, IN #!# tree-service|flora',
      'tree service in Camden, IN #!# tree-service|camden',
      'tree service in Rossville, IN #!# tree-service|rossville',
    ]);
    const meta = JSON.parse(await readFile(join(dir, 'run.json'), 'utf8'));
    ok(!Number.isNaN(Date.parse(meta.createdAt)));
    ok(/^\d{4}-\d{2}-\d{2}-delphi$/.test(meta.runId), meta.runId);
    deepEqual(meta.places[0], { town: 'Delphi', state: 'IN', slug: 'delphi' });
    deepEqual(meta.trades, [{ label: 'tree service', slug: 'tree-service' }]);
    equal(meta.depth, 1);
    equal(meta.scraperVersion, '1.30.1');
    equal(meta.status, 'done');
    equal(meta.rows, 3);
    // While the scraper ran, run.json did not yet say the run was done.
    ok((await readFile(join(dir, 'scrape.log'), 'utf8')).includes('run.json status while running: running'));
  });
});

test('--town replaces home and the nearby defaults; --nearby replaces nearby', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--town', 'Monticello, IN', '--trades', 'barber shop, tree service']);
    equal(r.code, 0, r.stderr);
    ok(r.stdout.includes('Searching 1 town × 2 trades (2 searches). This takes about 1 minute.'), r.stdout);
    const dir = await onlyRunDir(ws);
    ok(dir.endsWith('-monticello'), dir);
    deepEqual(await queryLines(dir), [
      'barber shop in Monticello, IN #!# barber-shop|monticello',
      'tree service in Monticello, IN #!# tree-service|monticello',
    ]);
  });
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--nearby', 'Logansport, IN; Peru, IN', '--trades', 'tree service']);
    equal(r.code, 0, r.stderr);
    const lines = await queryLines(await onlyRunDir(ws));
    equal(lines.length, 3);
    ok(lines[0].includes('Delphi') && lines[1].includes('Logansport') && lines[2].includes('Peru'));
  });
});

test('a same-day, same-town re-run gets a -2 folder', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    equal((await scrape(ws, ['--town', 'Delphi, IN', '--trades', 'tree service'])).code, 0);
    equal((await scrape(ws, ['--town', 'Delphi, IN', '--trades', 'tree service'])).code, 0);
    const names = (await readdir(join(ws, 'leads'))).sort();
    equal(names.length, 2);
    ok(names[1].endsWith('-delphi-2'), names.join());
    const meta = JSON.parse(await readFile(join(ws, 'leads', names[1], 'run.json'), 'utf8'));
    equal(meta.runId, names[1]);
  });
});

test('a scraper that finds nothing ends in a plain message', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--trades', 'tree service'], { FAKE_MODE: 'empty' });
    equal(r.code, 1);
    ok(r.stderr.startsWith('✖ The map search found nothing'), r.stderr);
    ok(r.stderr.includes('→ Check your internet'), r.stderr);
    ok(r.stderr.includes('docs/TROUBLESHOOTING.md#map-search'), r.stderr);
    // The header-only raw.csv stays behind, so only run.json can say the run failed.
    const dir = await onlyRunDir(ws);
    ok((await readdir(dir)).includes('raw.csv'));
    equal((await runMeta(dir)).status, 'failed');
  });
});

test('a scraper that saves no results file at all also found nothing', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--trades', 'tree service'], { FAKE_MODE: 'none' });
    equal(r.code, 1);
    ok(r.stderr.startsWith('✖ The map search found nothing'), r.stderr);
    equal((await runMeta(await onlyRunDir(ws))).status, 'failed');
  });
});

test('a results file that cannot be read is an error, not "found nothing"', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--trades', 'tree service'], { FAKE_MODE: 'unreadable' });
    equal(r.code, 1);
    ok(r.stderr.startsWith('✖ ') && r.stderr.includes('\n→ '), r.stderr);
    ok(!r.stderr.includes('found nothing'), r.stderr);
    equal((await runMeta(await onlyRunDir(ws))).status, 'failed');
  });
});

test('one place found reads "1 place saved"', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--town', 'Delphi, IN', '--trades', 'tree service'], { FAKE_MODE: 'one' });
    equal(r.code, 0, r.stderr);
    ok(r.stdout.includes('Searching 1 town × 1 trade (1 search). This takes about 1 minute.'), r.stdout);
    ok(r.stdout.includes('✓ 1 place saved to '), r.stdout);
    const meta = await runMeta(await onlyRunDir(ws));
    equal(meta.status, 'done');
    equal(meta.rows, 1);
  });
});

test('a scraper that crashes points at scrape.log', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--trades', 'tree service'], { FAKE_MODE: 'crash' });
    equal(r.code, 1);
    ok(r.stderr.startsWith('✖ The map search stopped with an error'), r.stderr);
    ok(r.stderr.includes('scrape.log'), r.stderr);
    const dir = await onlyRunDir(ws);
    const log = await readFile(join(dir, 'scrape.log'), 'utf8');
    ok(log.includes('boom'));
    equal((await runMeta(dir)).status, 'failed');
  });
});

test('a scraper that cannot start is reported as a stopped search', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--trades', 'tree service'], { LSK_SCRAPER: join(ws, 'missing.mjs') });
    equal(r.code, 1);
    ok(r.stderr.startsWith('✖ The map search stopped with an error'), r.stderr);
    equal((await runMeta(await onlyRunDir(ws))).status, 'failed');
  });
});

test('no config and no --town asks for /setup', async () => {
  await withWorkspace(null, async (ws) => {
    const r = await scrape(ws, ['--trades', 'tree service']);
    equal(r.code, 1);
    ok(r.stderr.startsWith('✖ '), r.stderr);
    ok(r.stderr.includes('→ Run /setup first'), r.stderr);
  });
});

test('--town works without a saved config', async () => {
  await withWorkspace(null, async (ws) => {
    const r = await scrape(ws, ['--town', 'Delphi, IN', '--trades', 'tree service']);
    equal(r.code, 0, r.stderr);
  });
});

test('bad options end in a plain message and make no run folder', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    for (const args of [
      ['--trades', 'tree service', '--depth', '0'],
      ['--trades', 'tree service', '--depth', '1.5'],
      ['--trades', 'tree service', '--depth', 'deep'],
      ['--trades', 'tree service', '--nearby', 'A, IN; B, IN; C, IN; D, IN; E, IN; F, IN; G, IN; H, IN; I, IN'],
      ['--trades', 'tree service', '--town', 'nowhere'],
      ['--trades', ' , '],
      ['--bogus'],
    ]) {
      const r = await scrape(ws, args);
      equal(r.code, 1, args.join(' '));
      ok(r.stderr.startsWith('✖ ') && r.stderr.includes('\n→ '), r.stderr);
    }
    await mkdir(join(ws, 'leads'), { recursive: true });
    deepEqual(await readdir(join(ws, 'leads')), []);
  });
});

test('8 nearby towns are accepted', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--trades', 'tree service', '--nearby', 'A, IN; B, IN; C, IN; D, IN; E, IN; F, IN; G, IN; H, IN']);
    equal(r.code, 0, r.stderr);
    ok(r.stdout.includes('Searching 9 towns × 1 trade (9 searches). This takes about 2 minutes.'), r.stdout);
  });
});

test('shown gives a path inside the kit relative to it, with forward slashes; one outside in full', () => {
  const root = join(tmpdir(), 'kit');
  equal(shown(join(root, 'workspace', 'leads', '2026-12-02-delphi', 'raw.csv'), root), 'workspace/leads/2026-12-02-delphi/raw.csv');
  const outside = join(tmpdir(), 'elsewhere', 'raw.csv');
  equal(shown(outside, root), outside.split(sep).join('/'));
});

test('scrape ends with the filter-leads command for its own run folder, in forward slashes', async () => {
  await withWorkspace(CONFIG, async (ws) => {
    const r = await scrape(ws, ['--town', 'Delphi, IN', '--trades', 'tree service']);
    equal(r.code, 0, r.stderr);
    const dir = (await onlyRunDir(ws)).split(sep).join('/');
    ok(r.stdout.includes(`✓ 3 places saved to ${dir}/raw.csv`), r.stdout);
    ok(r.stdout.trimEnd().endsWith(`Next: node scripts/filter-leads.mjs ${dir}`), r.stdout);
  });
});
