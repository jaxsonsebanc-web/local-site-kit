import { slugify } from './slug.mjs';

/**
 * One line per trade x town: "<trade> in <Town>, <ST> #!# <trade-slug>|<town-slug>".
 * The scraper hands the text after #!# back as input_id, so every result row says which search found it.
 */
export function buildQueries({ trades, places }) {
  const lines = [];
  for (const trade of trades) {
    for (const { town, state } of places) {
      lines.push(`${trade} in ${town}, ${state} #!# ${slugify(trade)}|${slugify(town)}`);
    }
  }
  return lines;
}

/** Reads a "trade-slug|town-slug" input_id; anything else (the scraper's own ids) gives null. */
export function parseInputId(id) {
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)\|([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(String(id ?? ''));
  return m ? { tradeSlug: m[1], townSlug: m[2] } : null;
}

/** Rule of thumb: 20 seconds per search per depth level, divided by 120; never under 1 minute. */
export function etaMinutes(queryCount, depth) {
  return Math.max(1, Math.ceil((queryCount * 20 * depth) / 120));
}

export function scraperArgs({ queriesPath, resultsPath, depth, concurrency }) {
  return [
    '-input', queriesPath,
    '-results', resultsPath,
    '-depth', String(depth),
    '-c', String(concurrency),
    '-exit-on-inactivity', '3m',
    '-lang', 'en',
  ];
}
