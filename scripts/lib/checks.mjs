import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { normalizePhone } from './phone.mjs';

export const OUTCOMES = ['confirmed_no_site', 'has_site', 'unsure'];

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written YYYY-MM-DD (so not 2026-02-31). */
function isRealDate(text) {
  const m = DATE_RE.exec(text);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/**
 * checks.json of a run, keyed by id: {outcome, evidence, checkedOn}. A missing file is {}.
 * A damaged one throws code CHECKS_DAMAGED with its path; a file that cannot be read throws the read error.
 */
export function readChecks(runDir) {
  const path = join(runDir, 'checks.json');
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const err = new Error('The saved checks file is damaged and cannot be read.');
    err.code = 'CHECKS_DAMAGED';
    err.path = path;
    throw err;
  }
  return parsed;
}

/** Writes a temp file, then swaps it in, so an interrupted save never leaves a half-written file. */
export function writeJsonAtomic(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
    renameSync(tmp, path);
  } catch (err) {
    // [LEARNED] — fs.rmSync silently does nothing on non-ASCII paths on Node 25 for Windows; unlinkSync works.
    try {
      unlinkSync(tmp);
    } catch {
      // The temp file was never made, or is already gone.
    }
    throw err;
  }
}

/** {confirmed_no_site, has_site, unsure}: how many of the given outcomes there are of each. */
function countOutcomes(outcomes) {
  const counts = Object.fromEntries(OUTCOMES.map((o) => [o, 0]));
  for (const outcome of outcomes) counts[outcome]++;
  return counts;
}

/**
 * Applies a batch of {id, outcome, evidence, checkedOn?} to checks without changing the input.
 * Any problem means nothing is applied: checks comes back as an unchanged copy and errors lists every problem.
 * counts says how many leads it applied of each outcome; a lead named twice counts once, by its later outcome.
 */
export function applyBatch(checks, batch, candidateIds, today) {
  const unchanged = { ...checks };
  const none = countOutcomes([]);
  if (!Array.isArray(batch) || batch.length === 0) {
    return { checks: unchanged, errors: ['the batch has to be a list with at least one check in it'], counts: none };
  }
  const next = { ...checks };
  const applied = new Map(); // id -> outcome, the later item winning
  const errors = [];
  batch.forEach((item, i) => {
    const where = `item ${i + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${where}: each check needs an id, an outcome and evidence`);
      return;
    }
    const rawId = typeof item.id === 'number' ? String(item.id) : item.id;
    if (typeof rawId !== 'string' || !rawId.trim()) {
      errors.push(`${where}: the id (the 10-digit phone number) is missing`);
      return;
    }
    const label = rawId.trim();
    const id = normalizePhone(label) ?? label;
    const problems = [];
    if (!candidateIds.has(id)) problems.push("not one of this search's candidates");
    if (!OUTCOMES.includes(item.outcome)) problems.push(`outcome must be one of ${OUTCOMES.join(', ')}`);
    const evidence = typeof item.evidence === 'string' ? item.evidence.trim() : '';
    if (!evidence) problems.push('evidence is empty; say what you found');
    let checkedOn = today;
    if (item.checkedOn !== undefined) {
      if (typeof item.checkedOn === 'string' && isRealDate(item.checkedOn)) checkedOn = item.checkedOn;
      else problems.push('checkedOn must be a real date like 2026-12-01');
    }
    if (problems.length) {
      for (const p of problems) errors.push(`${label}: ${p}`);
      return;
    }
    next[id] = { outcome: item.outcome, evidence, checkedOn };
    applied.set(id, item.outcome);
  });
  return errors.length ? { checks: unchanged, errors, counts: none } : { checks: next, errors, counts: countOutcomes(applied.values()) };
}
