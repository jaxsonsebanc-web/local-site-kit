#!/usr/bin/env node
// Usage: node scripts/make-sheet.mjs [runDir]
// Writes call-sheet.csv (only businesses confirmed to have no website) and unsure.csv next to the checks.
// With no runDir, uses the newest finished search. Open the sheet in Excel.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readCsvObjects, writeCsvObjects } from './lib/csv.mjs';
import { writeJsonAtomic } from './lib/checks.mjs';
import { chooseRunDir, loadRun } from './lib/leads.mjs';
import { LEADS_DIR, SEEN_PATH } from './lib/paths.mjs';
import { fail } from './lib/run.mjs';
import { DNC_NOTICE, SHEET_COLUMNS, UNSURE_COLUMNS, sheetRows, updateSeen } from './lib/sheet.mjs';

const USAGE = 'Run it like: node scripts/make-sheet.mjs';
const TOP = 10;

function readSeen() {
  let text;
  try {
    text = readFileSync(SEEN_PATH, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    return fail('Your list of businesses you already checked could not be read.', `Close it if it is open in another program (${SEEN_PATH}), then run this again.`);
  }
  try {
    const seen = JSON.parse(text);
    if (seen && typeof seen === 'object' && !Array.isArray(seen)) return seen;
  } catch {
    // reported below
  }
  return fail('Your list of businesses you already checked is damaged.', `Move ${SEEN_PATH} somewhere else, then run this again.`);
}

/** Status and Notes typed into an earlier sheet, by phone, so making the sheet again does not wipe them. */
function earlierNotes(runDir) {
  const notes = new Map();
  for (const name of ['call-sheet.csv', 'unsure.csv']) {
    const path = join(runDir, name);
    if (!existsSync(path)) continue;
    try {
      for (const row of readCsvObjects(path)) {
        if (row.Phone && (row.Status || row.Notes)) notes.set(row.Phone, { Status: row.Status, Notes: row.Notes });
      }
    } catch {
      // An unreadable old sheet just means nothing to carry over.
    }
  }
  return notes;
}

function funnel(run, checked, confirmed, unsure) {
  const total = run.report?.total ?? run.candidates.length;
  const tail = unsure > 0 ? ` (${unsure} unsure, in unsure.csv)` : '';
  return `Funnel: ${total} ${total === 1 ? 'place' : 'places'} found → ${run.candidates.length} with no website listed → ${checked} checked → ${confirmed} confirmed no website${tail}`;
}

async function main() {
  let positionals;
  try {
    ({ positionals } = parseArgs({ options: {}, allowPositionals: true }));
    if (positionals.length > 1) throw new Error('too many');
  } catch {
    return fail('I did not understand what you gave me.', USAGE);
  }
  const chosen = chooseRunDir(positionals[0], LEADS_DIR);
  if (chosen.problem) return fail(chosen.problem.message, chosen.problem.next);
  const runDir = chosen.dir;

  let run;
  try {
    run = loadRun(runDir);
  } catch (err) {
    if (err.code === 'CHECKS_DAMAGED') {
      return fail('The saved checks for this search are damaged and cannot be read.', `Move ${join(runDir, 'checks.json')} somewhere else, then run this again.`);
    }
    throw err;
  }
  const { sheet, unsure } = sheetRows(run.candidates, run.checks, earlierNotes(runDir));
  const checked = run.candidates.filter((c) => run.checks[c.id]).length;

  const seen = readSeen(); // before any write, so a damaged list stops everything
  const sheetPath = join(runDir, 'call-sheet.csv');
  const unsurePath = join(runDir, 'unsure.csv');
  try {
    if (sheet.length) writeCsvObjects(sheetPath, SHEET_COLUMNS, sheet, { bom: true });
    if (unsure.length) writeCsvObjects(unsurePath, UNSURE_COLUMNS, unsure, { bom: true });
  } catch {
    return fail('I could not save the sheet.', 'Close call-sheet.csv and unsure.csv if they are open in Excel, then run this again.');
  }
  try {
    writeJsonAtomic(SEEN_PATH, updateSeen(seen, run.candidates, run.checks, run.runId));
  } catch {
    return fail('I could not update your list of businesses you already checked.', `Close it if it is open in another program (${SEEN_PATH}), then run this again.`);
  }

  console.log(funnel(run, checked, sheet.length, unsure.length));
  if (sheet.length) {
    sheet.slice(0, TOP).forEach((r, i) => {
      console.log(`${i + 1}. ${r.Business} · ${r.Trade} · ${r.Phone} · ${r.Town} · ${r.Reviews} ${r.Reviews === '1' ? 'review' : 'reviews'}`);
    });
    console.log(`Saved: ${sheetPath}`);
  } else {
    console.log('There is no call sheet yet because no business is confirmed as having no website.');
  }
  if (unsure.length) console.log(`Saved: ${unsurePath}`);
  console.log(DNC_NOTICE);
}

// Run only when this file is executed directly, so tests can import it.
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    await main();
  } catch {
    fail('Something went wrong while making the call sheet.', USAGE);
  }
}
