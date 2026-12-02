import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { readChecks } from './checks.mjs';
import { readCsvObjects } from './csv.mjs';
import { normalizeName } from './filter.mjs';
import { LEADS_DIR, latestRunDir } from './paths.mjs';
import { normalizePhone } from './phone.mjs';

const RAW_FIELDS = [
  'title', 'category', 'address', 'complete_address', 'open_hours', 'phone', 'website', 'review_count', 'review_rating',
  'reviews_per_rating', 'user_reviews', 'about', 'descriptions', 'images', 'thumbnail', 'link', 'price_range',
];

function readJsonIfThere(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Picks the run folder a CLI works on: the one named, else the newest finished search. It must have a candidates.csv.
 * Returns {dir}, or {problem: {message, next}} for the CLI to show with fail().
 */
export function chooseRunDir(arg, leadsDir = LEADS_DIR) {
  const searchFirst = 'Run /find-leads to search first.';
  let dir;
  if (arg === undefined) {
    dir = latestRunDir(leadsDir, { doneOnly: true });
    if (!dir) return { problem: { message: 'There is no finished search yet.', next: searchFirst } };
  } else {
    dir = resolve(arg);
    let isDir = false;
    try {
      isDir = statSync(dir).isDirectory();
    } catch {
      // not there
    }
    if (!isDir) return { problem: { message: `I cannot find the search folder ${arg}.`, next: `${searchFirst} Or check the folder name.` } };
  }
  if (!existsSync(join(dir, 'candidates.csv'))) {
    const cmd = arg === undefined ? 'node scripts/filter-leads.mjs' : `node scripts/filter-leads.mjs "${dir}"`;
    return { problem: { message: `The search in ${basename(dir)} has not been filtered yet.`, next: `Run ${cmd} first, then try again.` } };
  }
  return { dir };
}

/** Every run folder in leadsDir that has a candidates.csv. */
export function listRunDirs(leadsDir = LEADS_DIR) {
  let entries;
  try {
    entries = readdirSync(leadsDir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((e) => e.isDirectory() && existsSync(join(leadsDir, e.name, 'candidates.csv')))
    .map((e) => join(leadsDir, e.name));
}

/** A run's candidates, checks, raw scraper rows (by 10-digit phone) and filter report. A header-only candidates.csv is just no candidates. */
export function loadRun(runDir) {
  const meta = readJsonIfThere(join(runDir, 'run.json')) ?? {};
  const candidates = readCsvObjects(join(runDir, 'candidates.csv'));
  const checks = readChecks(runDir);
  const report = readJsonIfThere(join(runDir, 'filter-report.json'));

  const byPhone = new Map();
  const byCid = new Map();
  if (existsSync(join(runDir, 'raw.csv'))) {
    for (const row of readCsvObjects(join(runDir, 'raw.csv'))) {
      const id = normalizePhone(row.phone);
      if (id && !byPhone.has(id)) byPhone.set(id, row);
      if (row.cid && !byCid.has(row.cid)) byCid.set(row.cid, row);
    }
  }
  // Two listings can share a phone; the candidate's own cid says which one it came from.
  const raw = new Map();
  for (const c of candidates) {
    const row = (c.cid && byCid.get(c.cid)) || byPhone.get(c.id);
    if (row) raw.set(c.id, row);
  }
  return { runId: meta.runId ?? basename(runDir), createdAt: meta.createdAt ?? '', candidates, checks, raw, report };
}

const reviewsOf = (c) => Number(c.reviews) || 0;

/** Best leads first: no website at all before a social page, then more reviews, then name. */
export function compareCandidates(a, b) {
  const rank = (c) => (c.kind === 'no_site' ? 0 : 1);
  return rank(a) - rank(b) || reviewsOf(b) - reviewsOf(a) || a.name.localeCompare(b.name);
}

/** The next n candidates nobody has checked yet, best first. */
export function nextUnchecked(candidates, checks, n) {
  return candidates.filter((c) => !checks[c.id]).sort(compareCandidates).slice(0, n);
}

function isPhoneQuery(query) {
  return /^[\d\s().+-]+$/.test(query) && query.replace(/\D/g, '').length >= 7;
}

/**
 * Leads matching a phone (7+ digits, any formatting: matches the end of the number) or a name (contains, ignoring
 * case, punctuation and LLC/Inc). The newest run wins when a lead is in several.
 */
export function findLeads(query, runDirs) {
  const text = String(query ?? '').trim();
  let test;
  if (isPhoneQuery(text)) {
    let digits = text.replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
    test = (c) => c.id.endsWith(digits);
  } else {
    const wanted = normalizeName(text);
    if (!wanted) return [];
    test = (c) => normalizeName(c.name).includes(wanted);
  }
  const newest = new Map();
  for (const dir of runDirs) {
    const run = loadRun(dir);
    const time = Date.parse(run.createdAt) || 0;
    for (const candidate of run.candidates) {
      if (!test(candidate)) continue;
      const earlier = newest.get(candidate.id);
      if (earlier && earlier.time >= time) continue;
      newest.set(candidate.id, {
        time,
        match: { candidate, check: run.checks[candidate.id] ?? null, runId: run.runId, createdAt: run.createdAt, raw: run.raw.get(candidate.id) ?? null },
      });
    }
  }
  return [...newest.values()].map((v) => v.match);
}

function parseIfJson(value) {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/** What Claude needs to judge one lead: the candidate row, its check, its run, and the scraper's raw fields (JSON parsed). */
export function leadFacts(match) {
  const raw = match.raw ? Object.fromEntries(RAW_FIELDS.map((f) => [f, parseIfJson(match.raw[f] ?? '')])) : null;
  return { candidate: match.candidate, check: match.check ?? null, runId: match.runId, raw };
}

/** True when a check is more than `days` days old. A missing or unreadable date counts as stale. */
export function isStale(checkedOn, today, days = 14) {
  const parse = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ''));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  };
  const age = (parse(today) - parse(checkedOn)) / 86_400_000;
  return Number.isNaN(age) || age > days;
}
