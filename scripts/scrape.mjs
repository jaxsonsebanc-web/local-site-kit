#!/usr/bin/env node
// Usage: node scripts/scrape.mjs [--town "<Town, ST>"] [--nearby "<Town, ST>; <Town, ST>"] [--trades "a,b"] [--depth 1]
// Searches Google Maps for each trade in each town and saves the results as raw.csv in a new folder under leads/.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parseCsv } from './lib/csv.mjs';
import { configProblems, parseTownState, readConfig } from './lib/config.mjs';
import { CONFIG_PATH, ROOT, newRunDir, scraperPath } from './lib/paths.mjs';
import { buildQueries, etaMinutes, scraperArgs } from './lib/queries.mjs';
import { fail, run } from './lib/run.mjs';
import { slugify } from './lib/slug.mjs';
import { SCRAPER_VERSION } from './get-scraper.mjs';

const MAX_NEARBY = 8;
const DEFAULT_NEARBY = 3;
const TRADES_PATH = join(ROOT, 'data', 'trades.json');
const HELP = 'Run it like: node scripts/scrape.mjs --town "Delphi, IN" --trades "barber shop"';
const SETUP = 'Run /setup first';
const MAP_SEARCH_HELP = 'Run /find-leads again. If it fails twice, see docs/TROUBLESHOOTING.md#map-search';

export function concurrency() {
  return Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));
}

/** A count with its word in the right form: "1 town", "3 towns", "1 search", "4 searches". */
export function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

/** The trade names in the text of data/trades.json (strings or {label}), or null when it is not a list. */
export function tradeLabels(text) {
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  return list.map((t) => (typeof t === 'string' ? t : t?.label)).filter((t) => typeof t === 'string' && t.trim());
}

/** Data rows in the scraper's results file. No file counts as none; any other read problem is a real error. */
function countRows(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return 0;
    throw err;
  }
  return Math.max(0, parseCsv(text).length - 1);
}

/** A path for the friend to read: relative to the kit when it is inside it, otherwise in full. */
function shown(path) {
  const rel = relative(ROOT, path);
  return rel.startsWith('..') || isAbsolute(rel) ? path : rel;
}

function today(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function parseTowns(text) {
  const towns = [];
  for (const part of text.split(';').map((p) => p.trim()).filter(Boolean)) {
    const t = parseTownState(part);
    if (!t) return { error: part };
    towns.push(t);
  }
  return { towns };
}

/** Home (or --town) first, then nearby towns; each town appears once. */
function chooseTowns(values) {
  let config = null;
  let home;
  if (values.town !== undefined) {
    home = parseTownState(values.town);
    if (!home) return fail(`I could not read "${values.town}" as a town.`, 'Write it like "Delphi, IN".');
  } else {
    try {
      config = readConfig();
    } catch (err) {
      if (err.code === 'CONFIG_DAMAGED') return fail(err.message, `Delete ${CONFIG_PATH}, then run /setup again.`);
      throw err;
    }
    if (configProblems(config).some((p) => p.setting === 'home')) {
      return fail('Your home town is not saved yet.', SETUP);
    }
    home = { town: config.homeTown, state: config.state };
  }

  let nearby;
  if (values.nearby !== undefined) {
    const parsed = parseTowns(values.nearby);
    if (parsed.error !== undefined) {
      return fail(`I could not read "${parsed.error}" as a town.`, 'Write nearby towns like "Flora, IN; Camden, IN".');
    }
    if (parsed.towns.length > MAX_NEARBY) {
      return fail(`You can search up to ${MAX_NEARBY} nearby towns at a time.`, `List ${MAX_NEARBY} or fewer, like "Flora, IN; Camden, IN".`);
    }
    nearby = parsed.towns;
  } else if (values.town !== undefined) {
    nearby = [];
  } else {
    nearby = (config.nearbyTowns ?? []).slice(0, DEFAULT_NEARBY);
  }

  const seen = new Set();
  const places = [];
  for (const { town, state } of [home, ...nearby]) {
    const key = `${slugify(town)}|${state}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push({ town, state, slug: slugify(town) });
  }
  return places;
}

/** The trade names to search: --trades, or every trade in data/trades.json. */
function chooseTrades(values) {
  let labels;
  if (values.trades !== undefined) {
    labels = values.trades.split(',').map((t) => t.trim()).filter(Boolean);
  } else {
    try {
      labels = tradeLabels(readFileSync(TRADES_PATH, 'utf8'));
    } catch {
      labels = null; // a missing or locked file is read the same as a damaged one
    }
    if (!labels) {
      return fail('The list of trades to search could not be read.', 'Name the trades yourself, like: --trades "barber shop, tree service"');
    }
  }
  const trades = [];
  for (const label of labels) {
    const slug = slugify(label);
    if (slug && !trades.some((t) => t.slug === slug)) trades.push({ label, slug });
  }
  if (trades.length === 0) return fail('There are no trades to search for.', 'Name them, like: --trades "barber shop, tree service"');
  return trades;
}

async function main() {
  let values;
  try {
    let positionals;
    ({ values, positionals } = parseArgs({
      options: {
        town: { type: 'string' },
        nearby: { type: 'string' },
        trades: { type: 'string' },
        depth: { type: 'string', default: '1' },
      },
      allowPositionals: true,
    }));
    if (positionals.length > 0) throw new Error('extra words');
  } catch {
    return fail('I did not understand one of the options you gave.', HELP);
  }
  if (!/^[1-9]\d*$/.test(values.depth)) {
    return fail('The search depth must be a whole number, 1 or more.', 'Leave it out, or use a number like: --depth 1');
  }
  const depth = Number(values.depth);

  const places = chooseTowns(values);
  const trades = chooseTrades(values);

  const override = process.env.LSK_SCRAPER;
  const scraper = override || scraperPath();
  if (!override && !existsSync(scraper)) {
    return fail('The map scraper is not installed yet.', SETUP);
  }

  const queries = buildQueries({ trades: trades.map((t) => t.label), places });
  const runDir = newRunDir(today(), places[0].slug);
  const queriesPath = join(runDir, 'queries.txt');
  const resultsPath = join(runDir, 'raw.csv');
  const logPath = join(runDir, 'scrape.log');
  writeFileSync(queriesPath, queries.join('\n') + '\n');

  // newRunDir wrote createdAt; keep it, because the newest createdAt marks the latest run.
  // status says how the run ended: "running" until the scraper is done, then "done" (with rows) or "failed".
  // A failed run can leave a raw.csv behind (header only, or part of a crashed search), so only status tells.
  const { createdAt } = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'));
  const meta = { createdAt, runId: basename(runDir), places, trades, depth, scraperVersion: SCRAPER_VERSION };
  const saveRun = (outcome) => writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...meta, ...outcome }, null, 2) + '\n');
  const failRun = (message, nextStep) => {
    saveRun({ status: 'failed' });
    return fail(message, nextStep);
  };
  saveRun({ status: 'running' });

  const eta = etaMinutes(queries.length, depth);
  console.log(
    `Searching ${plural(places.length, 'town')} × ${plural(trades.length, 'trade')} (${plural(queries.length, 'search', 'searches')}). This takes about ${plural(eta, 'minute')}.`,
  );

  const args = scraperArgs({ queriesPath, resultsPath, depth, concurrency: concurrency() });
  const isScript = /\.mjs$/i.test(scraper);
  let result;
  let rows = 0;
  try {
    result = await run(isScript ? process.execPath : scraper, isScript ? [resolve(scraper), ...args] : args, {
      cwd: runDir,
      env: { ...process.env, DISABLE_TELEMETRY: '1' },
      logFile: logPath,
    });
    if (result.code === 0) rows = countRows(resultsPath);
  } catch (err) {
    saveRun({ status: 'failed' }); // anything unexpected still leaves the run marked as failed
    throw err;
  }
  if (result.code !== 0) {
    return failRun(`The map search stopped with an error (details in ${shown(logPath)}).`, MAP_SEARCH_HELP);
  }
  if (rows < 1) return failRun('The map search found nothing.', 'Check your internet, then run /find-leads again. If it fails twice, see docs/TROUBLESHOOTING.md#map-search');

  saveRun({ status: 'done', rows });
  console.log(`✓ ${plural(rows, 'place')} saved to ${shown(resultsPath)}`);
  console.log('Next: node scripts/filter-leads.mjs');
}

// Run only when this file is executed directly, so tests can import it.
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    await main();
  } catch {
    fail('The map search could not be started.', MAP_SEARCH_HELP);
  }
}
