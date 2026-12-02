// workspace/sites/index.csv: where each deployed site lives. One row per slug.
import { existsSync } from 'node:fs';
import { readCsvObjects, writeCsvObjects } from './csv.mjs';

export const SITE_INDEX_COLUMNS = ['slug', 'name', 'url', 'project', 'deployedAt'];

/** Adds the row, or replaces the row with the same slug (keeping its place). */
export function upsertSiteIndex(path, row) {
  const rows = existsSync(path) ? readCsvObjects(path) : [];
  const at = rows.findIndex((r) => r.slug === row.slug);
  if (at === -1) rows.push(row);
  else rows[at] = row;
  writeCsvObjects(path, SITE_INDEX_COLUMNS, rows, { bom: true });
}
