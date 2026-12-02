#!/usr/bin/env node
// Usage: node scripts/lead-info.mjs --next <n> [runDir]    the next n businesses nobody has checked yet (JSON)
//        node scripts/lead-info.mjs --find "<name or phone>"   everything known about one business (JSON)
// With no runDir, --next uses the newest finished search; --find looks through every search.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { localDate } from './lib/dates.mjs';
import { chooseRunDir, findLeads, isStale, leadFacts, listRunDirs, loadRun, nextUnchecked } from './lib/leads.mjs';
import { LEADS_DIR } from './lib/paths.mjs';
import { fail } from './lib/run.mjs';

const USAGE = 'Run it like: node scripts/lead-info.mjs --next 5   or   node scripts/lead-info.mjs --find "Bob\'s Lawn Care"';

/** A damaged checks.json gets the same plain words as make-sheet; anything else goes on up. */
function failIfChecksDamaged(err) {
  if (err?.code !== 'CHECKS_DAMAGED') throw err;
  return fail('The saved checks for this search are damaged and cannot be read.', `Move ${err.path} somewhere else, then run this again.`);
}

function next(count, runArg) {
  const chosen = chooseRunDir(runArg, LEADS_DIR);
  if (chosen.problem) return fail(chosen.problem.message, chosen.problem.next);
  let run;
  try {
    run = loadRun(chosen.dir);
  } catch (err) {
    return failIfChecksDamaged(err);
  }
  const out = nextUnchecked(run.candidates, run.checks, count).map((c) => ({
    id: c.id, name: c.name, trade: c.trade, town: c.town, state: c.state, phone: c.phone,
    website: c.website, kind: c.kind, reviews: Number(c.reviews) || 0,
  }));
  console.log(JSON.stringify(out, null, 2));
}

function find(query) {
  const dirs = listRunDirs(LEADS_DIR);
  if (dirs.length === 0) return fail('There are no searches to look through yet.', 'Run /find-leads to search first.');
  let matches;
  try {
    matches = findLeads(query, dirs); // reads every search, so one damaged checks.json stops it
  } catch (err) {
    return failIfChecksDamaged(err);
  }
  if (matches.length === 0) {
    return fail(`No business matches "${query}".`, 'Check the spelling, or try its phone number.');
  }
  if (matches.length > 1) {
    console.log(JSON.stringify(matches.map((m) => ({ id: m.candidate.id, name: m.candidate.name, town: m.candidate.town, runId: m.runId })), null, 2));
    process.stderr.write(`✖ ${matches.length} businesses match "${query}".\n→ Run it again with the phone number of the one you mean.\n`);
    process.exitCode = 2;
    return;
  }
  const [match] = matches;
  const stale = match.check ? isStale(match.check.checkedOn, localDate()) : false;
  console.log(JSON.stringify({ ...leadFacts(match), stale }, null, 2));
}

async function main() {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({ options: { next: { type: 'string' }, find: { type: 'string' } }, allowPositionals: true }));
    if (positionals.length > 1) throw new Error('too many');
    if ((values.next === undefined) === (values.find === undefined)) throw new Error('one of --next or --find');
    if (values.find !== undefined && positionals.length) throw new Error('--find searches every search');
  } catch {
    return fail('I did not understand what you gave me.', USAGE);
  }
  if (values.find !== undefined) return find(values.find);
  if (!/^[1-9]\d*$/.test(values.next)) return fail('--next needs a whole number of businesses, like 5.', USAGE);
  return next(Number(values.next), positionals[0]);
}

// Run only when this file is executed directly, so tests can import it.
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    await main();
  } catch {
    fail('Something went wrong while looking up the businesses.', USAGE);
  }
}
