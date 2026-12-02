import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..', '..');
// An empty LSK_WORKSPACE counts as unset; a relative one is made absolute once, here.
export const WORKSPACE = process.env.LSK_WORKSPACE ? resolve(process.env.LSK_WORKSPACE) : join(ROOT, 'workspace');
// The scraper binary lives with the kit, so BIN_DIR never follows LSK_WORKSPACE.
export const BIN_DIR = join(ROOT, 'workspace', 'bin');
export const LEADS_DIR = join(WORKSPACE, 'leads');
export const SITES_DIR = join(WORKSPACE, 'sites');
export const CONFIG_PATH = join(WORKSPACE, 'config.json');
export const SEEN_PATH = join(LEADS_DIR, 'seen.json');
export const SKIP_LIST_PATH = join(WORKSPACE, 'skip-list.csv');
export const SITES_INDEX = join(SITES_DIR, 'index.csv');
export const WRANGLER_SCRATCH = join(WORKSPACE, '.wrangler-scratch');

export function scraperPath() {
  return join(BIN_DIR, 'google-maps-scraper.exe');
}

/** Creates leads/<date>-<town>[-2|-3...] and writes run.json {createdAt}. */
export function newRunDir(date, townSlug, leadsDir = LEADS_DIR, now = new Date()) {
  mkdirSync(leadsDir, { recursive: true });
  const base = `${date}-${townSlug}`;
  for (let n = 1; ; n++) {
    const dir = join(leadsDir, n === 1 ? base : `${base}-${n}`);
    try {
      mkdirSync(dir);
    } catch (err) {
      if (err.code === 'EEXIST') continue;
      throw err;
    }
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ createdAt: now.toISOString() }) + '\n');
    return dir;
  }
}

/**
 * The run folder with the newest run.json createdAt (not the newest name), or null.
 * With doneOnly, folders whose run.json status is not "done" are skipped.
 */
export function latestRunDir(leadsDir = LEADS_DIR, { doneOnly = false } = {}) {
  let entries;
  try {
    entries = readdirSync(leadsDir, { withFileTypes: true });
  } catch {
    return null;
  }
  let best = null;
  let bestTime = -Infinity;
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    let time;
    try {
      const meta = JSON.parse(readFileSync(join(leadsDir, e.name, 'run.json'), 'utf8'));
      if (doneOnly && meta.status !== 'done') continue;
      time = Date.parse(meta.createdAt);
    } catch {
      continue;
    }
    if (Number.isNaN(time)) continue;
    if (time > bestTime) {
      bestTime = time;
      best = join(leadsDir, e.name);
    }
  }
  return best;
}
