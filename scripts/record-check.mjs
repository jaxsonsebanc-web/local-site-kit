#!/usr/bin/env node
// Usage: node scripts/record-check.mjs [runDir] --batch <file.json>
// Saves the results of website checks into the search's checks.json.
// The batch file is a list of {id, outcome, evidence, checkedOn?}. If anything in it is wrong, nothing is saved.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { applyBatch, readChecks, writeJsonAtomic } from './lib/checks.mjs';
import { readCsvObjects } from './lib/csv.mjs';
import { localDate } from './lib/dates.mjs';
import { chooseRunDir } from './lib/leads.mjs';
import { LEADS_DIR } from './lib/paths.mjs';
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
  } catch (err) {
    if (err.code === 'CHECKS_DAMAGED') {
      return fail('The saved checks for this search are damaged and cannot be read.', `Move ${err.path} somewhere else, then run this again.`);
    }
    return fail(`I could not read the saved checks in ${join(runDir, 'checks.json')}.`, 'Close checks.json if it is open in another program, then run this again.');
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

  const { counts } = result;
  const total = counts.confirmed_no_site + counts.has_site + counts.unsure;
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
