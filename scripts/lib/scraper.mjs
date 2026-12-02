// Running the map scraper, shared by scrape.mjs and smoke-test.mjs so both launch it the same way.
import { existsSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { parseCsv } from './csv.mjs';
import { scraperPath } from './paths.mjs';
import { scraperArgs } from './queries.mjs';
import { run } from './run.mjs';

export function concurrency() {
  return Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));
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
export function countRows(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return 0;
    throw err;
  }
  return Math.max(0, parseCsv(text).length - 1);
}

/** The scraper to run: LSK_SCRAPER when set (tests), else the installed binary. null when the binary is not there. */
export function findScraper() {
  const override = process.env.LSK_SCRAPER;
  if (override) return override;
  const installed = scraperPath();
  return existsSync(installed) ? installed : null;
}

/**
 * Runs the scraper on a queries file. Resolves {crashed, rows}: crashed is a non-zero exit, rows the data rows
 * saved (0 after a crash). Throws if the results file exists but cannot be read.
 */
export async function runScraper({ scraper, queriesPath, resultsPath, depth, cwd, logFile }) {
  const args = scraperArgs({ queriesPath, resultsPath, depth, concurrency: concurrency() });
  const isScript = /\.mjs$/i.test(scraper);
  const result = await run(isScript ? process.execPath : scraper, isScript ? [resolve(scraper), ...args] : args, {
    cwd,
    env: { ...process.env, DISABLE_TELEMETRY: '1' },
    logFile,
  });
  if (result.code !== 0) return { crashed: true, rows: 0 };
  return { crashed: false, rows: countRows(resultsPath) };
}
