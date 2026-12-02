#!/usr/bin/env node
// Usage: node scripts/make-sheet.mjs [runDir]
// Writes call-sheet.csv (only businesses confirmed to have no website) and unsure.csv next to the checks.
// With no runDir, uses the newest finished search. Open the sheet in Excel.
import { readFileSync, unlinkSync } from 'node:fs';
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
const SHEET_FILE = 'call-sheet.csv';
const UNSURE_FILE = 'unsure.csv';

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

/** Excel holding a file open shows up as EBUSY (or EPERM). */
const isOpenElsewhere = (err) => err?.code === 'EBUSY' || err?.code === 'EPERM';

const closeIt = (name) => `Close ${name} in Excel, then run this again.`;

/**
 * Status and Notes typed into an earlier sheet, by phone, so making the sheet again does not wipe them.
 * An earlier sheet that is there but cannot be read stops everything before anything is written,
 * because writing the new sheet would throw away what was typed into it.
 */
function earlierNotes(runDir) {
  const notes = new Map();
  for (const name of [SHEET_FILE, UNSURE_FILE]) {
    const path = join(runDir, name);
    let rows;
    try {
      rows = readCsvObjects(path);
    } catch (err) {
      if (err.code === 'ENOENT') continue; // no earlier sheet, so no earlier notes
      if (isOpenElsewhere(err)) return fail(`I could not read ${path}. It is probably open in Excel.`, closeIt(name));
      return fail(
        `I could not read the earlier ${name} in ${runDir}, so I stopped before writing over the Status and Notes in it.`,
        `Rename ${name} (for example to ${name.replace(/\.csv$/, '')}-old.csv) so it isn't overwritten, then run this again.`,
      );
    }
    for (const row of rows) {
      if (row.Phone && (row.Status || row.Notes)) notes.set(row.Phone, { Status: row.Status, Notes: row.Notes });
    }
  }
  return notes;
}

/**
 * Writes one sheet, or removes the earlier one when its list is now empty, so a lead that has
 * left the list never lingers on an old file. earlierNotes has already read anything still on a list.
 */
function saveSheet(runDir, name, columns, rows) {
  const path = join(runDir, name);
  try {
    if (rows.length) {
      writeCsvObjects(path, columns, rows, { bom: true });
    } else {
      try {
        unlinkSync(path); // never fs.rmSync: it silently does nothing on non-ASCII paths on Node 25 for Windows
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
    }
  } catch (err) {
    const what = rows.length ? `save ${path}` : `remove the out-of-date ${path}`;
    if (isOpenElsewhere(err)) return fail(`I could not ${what}. It is probably open in Excel.`, closeIt(name));
    return fail(`I could not ${what}.`, `Check that you can save files in ${runDir}, then run this again.`);
  }
  return path;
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
  const sheetPath = saveSheet(runDir, SHEET_FILE, SHEET_COLUMNS, sheet);
  const unsurePath = saveSheet(runDir, UNSURE_FILE, UNSURE_COLUMNS, unsure);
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
    console.log(`✓ Saved: ${sheetPath}`);
  } else {
    console.log('There is no call sheet yet because no business is confirmed as having no website.');
  }
  if (unsure.length) console.log(`✓ Saved: ${unsurePath}`);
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
