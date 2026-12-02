#!/usr/bin/env node
// Usage: node scripts/record-check.mjs [runDir] --batch <file.json>
// Saves the results of website checks into the search's checks.json.
// The batch file is a list of {id, outcome, evidence, checkedOn?}. If anything in it is wrong, nothing is saved.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { OUTCOMES, applyBatch, readChecks, writeJsonAtomic } from './lib/checks.mjs';
import { readCsvObjects } from './lib/csv.mjs';
import { localDate } from './lib/dates.mjs';
import { chooseRunDir } from './lib/leads.mjs';
import { LEADS_DIR } from './lib/paths.mjs';
import { normalizePhone } from './lib/phone.mjs';
import { fail } from './lib/run.mjs';

const USAGE = 'Run it like: node scripts/record-check.mjs --batch checks.json';
const MAX_SHOWN = 10;

function readBatch(path) {
  let text;
  try {
    text = readFileSync(resolve(path), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return fail(`I cannot find the batch file ${path}.`, 'Check the file name, then run this again.');
    return fail(`I could not read the batch file ${path}.`, 'Close it if it is open in another program, then run this again.');
  }
  try {
    return JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return fail(`The batch file ${path} is not a valid list of checks.`, 'Write it again as a JSON list like [{"id":"7655550100","outcome":"unsure","evidence":"..."}].');
  }
}

/** How many checks of each outcome the batch holds, counting an id once however often it appears. */
function tally(batch) {
  const last = new Map();
  for (const item of batch) last.set(normalizePhone(String(item.id)) ?? String(item.id).trim(), item.outcome);
  const counts = Object.fromEntries(OUTCOMES.map((o) => [o, 0]));
  for (const outcome of last.values()) counts[outcome]++;
  return { total: last.size, counts };
}

async function main() {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({ options: { batch: { type: 'string' } }, allowPositionals: true }));
    if (positionals.length > 1) throw new Error('too many');
  } catch {
    return fail('I did not understand what you gave me.', USAGE);
  }
  if (!values.batch) return fail('There is no batch file to save.', USAGE);

  const chosen = chooseRunDir(positionals[0], LEADS_DIR);
  if (chosen.problem) return fail(chosen.problem.message, chosen.problem.next);
  const runDir = chosen.dir;

  let checks;
  try {
    checks = readChecks(runDir);
  } catch {
    return fail('The saved checks for this search are damaged and cannot be read.', `Move ${join(runDir, 'checks.json')} somewhere else, then run this again.`);
  }
  const ids = new Set(readCsvObjects(join(runDir, 'candidates.csv')).map((c) => c.id));

  const batch = readBatch(values.batch);
  const result = applyBatch(checks, batch, ids, localDate());
  if (result.errors.length) {
    const shown = result.errors.slice(0, MAX_SHOWN).map((e) => `  - ${e}`);
    if (result.errors.length > MAX_SHOWN) shown.push(`  - and ${result.errors.length - MAX_SHOWN} more`);
    return fail(`Nothing was saved. The batch has ${result.errors.length === 1 ? 'a problem' : 'problems'}:\n${shown.join('\n')}`, 'Fix those in the batch file, then run this again.');
  }
  try {
    writeJsonAtomic(join(runDir, 'checks.json'), result.checks);
  } catch {
    return fail('I could not save the checks.', 'Close checks.json if it is open in another program, then run this again.');
  }

  const { total, counts } = tally(batch);
  console.log(`✓ Saved ${total} ${total === 1 ? 'check' : 'checks'}: ${counts.confirmed_no_site} no website, ${counts.has_site} has a website, ${counts.unsure} unsure.`);
}

// Run only when this file is executed directly, so tests can import it.
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    await main();
  } catch {
    fail('Something went wrong while saving the checks.', USAGE);
  }
}
