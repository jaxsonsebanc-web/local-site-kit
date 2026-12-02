// Shared by the checks, leads and sheet tests: builds a temp workspace and run folders on disk.
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeCsvObjects } from '../../scripts/lib/csv.mjs';

export const CAND_COLUMNS = ['id', 'name', 'category', 'phone', 'town', 'state', 'address', 'rating', 'reviews', 'website', 'kind', 'mapsLink', 'cid', 'trade'];
export const RAW_COLUMNS = ['title', 'category', 'address', 'complete_address', 'open_hours', 'phone', 'website', 'review_count', 'review_rating', 'reviews_per_rating', 'user_reviews', 'about', 'descriptions', 'images', 'thumbnail', 'link', 'price_range', 'cid'];

/** A candidates.csv row; the phone follows the 10-digit id given. */
export function cand(id, o = {}) {
  return {
    id, name: `Biz ${id}`, category: 'Lawn care service', phone: `(${id.slice(0, 3)}) ${id.slice(3, 6)}-${id.slice(6)}`,
    town: 'Delphi', state: 'IN', address: '1 Main St, Delphi, IN 46923', rating: '4.500000', reviews: '10',
    website: '', kind: 'no_site', mapsLink: `https://maps.example/${id}`, cid: id, trade: 'lawn care', ...o,
  };
}

export async function tempWorkspace() {
  const ws = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  const leads = join(ws, 'leads');
  await mkdir(leads, { recursive: true });
  return { ws, leads };
}

/**
 * Makes leads/<name>/ with run.json and, when candidates is an array, candidates.csv (header-only for []).
 * Also writes filter-report.json when report is given, raw.csv when raw is an array, checks.json when checks is given.
 */
export async function makeRun(leads, name, { createdAt = '2026-12-01T10:00:00.000Z', status = 'done', candidates, report, raw, checks } = {}) {
  const dir = join(leads, name);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'run.json'), JSON.stringify({ createdAt, runId: name, places: [], trades: [], depth: 1, scraperVersion: 'v1', status, rows: 0 }));
  if (candidates) writeCsvObjects(join(dir, 'candidates.csv'), CAND_COLUMNS, candidates, { bom: true });
  if (report) await writeFile(join(dir, 'filter-report.json'), JSON.stringify({ runId: name, ...report }));
  if (raw) writeCsvObjects(join(dir, 'raw.csv'), RAW_COLUMNS, raw);
  if (checks) await writeFile(join(dir, 'checks.json'), JSON.stringify(checks, null, 2));
  return dir;
}
