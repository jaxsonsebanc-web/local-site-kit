#!/usr/bin/env node
// Usage: node scripts/filter-leads.mjs [runDir]
// Reads a finished search (raw.csv) and keeps only places with no website of their own.
// Writes candidates.csv and filter-report.json next to it. With no runDir, uses the newest finished search.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readCsvObjects, writeCsvObjects } from './lib/csv.mjs';
import { DROP_REASONS, filterLeads, nameTownKey } from './lib/filter.mjs';
import { LEADS_DIR, ROOT, SEEN_PATH, SKIP_LIST_PATH, latestRunDir } from './lib/paths.mjs';
import { normalizePhone } from './lib/phone.mjs';
import { fail } from './lib/run.mjs';

const COLUMNS = ['id', 'name', 'category', 'phone', 'town', 'state', 'address', 'rating', 'reviews', 'website', 'kind', 'mapsLink', 'cid', 'trade'];
const SEARCH_FIRST = 'Run /find-leads to search first.';
const SEARCH_AGAIN = 'Run /find-leads again.';

// How each drop reason reads in the summary line: [one, many]. has_site comes first; the rest follow the drop order.
const REASON_TEXT = {
  has_site: ['has a website', 'have a website'],
  closed: ['is closed', 'are closed'],
  no_phone: ['has no phone number', 'have no phone number'],
  toll_free: ['has a toll-free number', 'have a toll-free number'],
  out_of_state: ['is in another state', 'are in another state'],
  chain: ['is a chain', 'are chains'],
  skip_list: ['is on your skip list', 'are on your skip list'],
  seen: ['was checked before', 'were checked before'],
  duplicate: ['is a duplicate', 'are duplicates'],
};

function readJson(path, what) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return undefined;
    return fail(`${what} could not be read.`, `Move ${path} somewhere else, then run this again.`);
  }
}

/** The kit's own lists in data/: a missing or damaged one means the kit is broken, not the friend's data. */
function readData(name) {
  try {
    const list = JSON.parse(readFileSync(join(ROOT, 'data', name), 'utf8'));
    if (Array.isArray(list)) return list.map(String);
  } catch {
    // reported below
  }
  return fail(`The kit's ${name} list could not be read.`, 'Ask Claude to run /doctor.');
}

/** phone,name,town rows the friend asked never to see again. A missing file means an empty list. */
function readSkipList() {
  const skip = { phones: new Set(), nameTown: new Set() };
  if (!existsSync(SKIP_LIST_PATH)) return skip;
  let rows;
  try {
    rows = readCsvObjects(SKIP_LIST_PATH);
  } catch {
    return fail('Your skip list could not be read.', `Close it if it is open in another program (${SKIP_LIST_PATH}), then run this again.`);
  }
  for (const r of rows) {
    const phone = normalizePhone(r.phone);
    if (phone) skip.phones.add(phone);
    if (r.name?.trim() && r.town?.trim()) skip.nameTown.add(nameTownKey(r.name, r.town));
  }
  return skip;
}

function chooseRunDir(arg) {
  if (arg !== undefined) return resolve(arg);
  const dir = latestRunDir(LEADS_DIR, { doneOnly: true });
  if (!dir) return fail('There is no finished search to look through yet.', SEARCH_FIRST);
  return dir;
}

function summary(report) {
  const parts = [];
  for (const reason of ['has_site', ...DROP_REASONS.filter((r) => r !== 'has_site')]) {
    const n = report.dropped[reason];
    if (n > 0) parts.push(`${n} ${REASON_TEXT[reason][n === 1 ? 0 : 1]}`);
  }
  const noun = report.total === 1 ? 'place' : 'places';
  const tail = parts.length ? ` (dropped: ${parts.join(', ')})` : '';
  return `✓ ${report.total} ${noun} → ${report.kept} with no website of their own${tail}`;
}

async function main() {
  let positionals;
  try {
    ({ positionals } = parseArgs({ options: {}, allowPositionals: true }));
    if (positionals.length > 1) throw new Error('too many');
  } catch {
    return fail('I did not understand what you gave me.', 'Run it like: node scripts/filter-leads.mjs   (or add the folder of one search)');
  }

  const runDir = chooseRunDir(positionals[0]);
  const name = basename(runDir);
  const meta = readJson(join(runDir, 'run.json'), `The search notes in ${name}`);
  if (meta === undefined) return fail(`${runDir} is not a search folder.`, SEARCH_FIRST);
  if (meta?.status !== 'done') {
    return fail(`The search in ${name} did not finish, so there is nothing to look through.`, SEARCH_AGAIN);
  }
  const rawPath = join(runDir, 'raw.csv');
  if (!existsSync(rawPath)) return fail(`The search results are missing from ${name}.`, SEARCH_AGAIN);
  console.log(`Reading ${name}`);

  let rows;
  try {
    rows = readCsvObjects(rawPath);
  } catch {
    return fail(`The search results in ${name} could not be read.`, SEARCH_AGAIN);
  }

  const seen = readJson(SEEN_PATH, 'Your list of businesses you already checked') ?? {};
  const ctx = {
    places: new Map((meta.places ?? []).map((p) => [p.slug, { town: p.town, state: p.state }])),
    tradeLabels: new Map((meta.trades ?? []).map((t) => [t.slug, t.label])),
    hosts: new Set(readData('social-hosts.json')),
    chains: readData('chains.json'),
    seen,
    skip: readSkipList(),
    runId: meta.runId ?? name,
  };

  const { candidates, report } = filterLeads(rows, ctx);
  try {
    writeCsvObjects(join(runDir, 'candidates.csv'), COLUMNS, candidates, { bom: true });
    writeFileSync(join(runDir, 'filter-report.json'), JSON.stringify({ runId: ctx.runId, ...report }, null, 2) + '\n');
  } catch {
    return fail(`I could not save the results in ${name}.`, 'Close candidates.csv if it is open in Excel, then run this again.');
  }

  console.log(summary(report));
  if (report.kept === 0) console.log('None of these places are missing a website. Try other towns: /find-leads <town> <state>');
}

// Run only when this file is executed directly, so tests can import it.
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    await main();
  } catch {
    fail('Something went wrong while looking through the search results.', SEARCH_AGAIN);
  }
}
