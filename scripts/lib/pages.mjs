// Cloudflare Pages through the pinned wrangler: its arguments, reading its project list, running it.
import { mkdirSync } from 'node:fs';
import { WRANGLER_SCRATCH } from './paths.mjs';
import { run, wranglerEntry } from './run.mjs';

/**
 * Reads `wrangler pages project list --json`. Text before the first "[" (the banner) is ignored.
 * "Project Domains" is one comma-separated string.
 */
export function parseProjectList(stdout) {
  const start = stdout.indexOf('[');
  const end = stdout.lastIndexOf(']');
  let rows;
  try {
    if (start === -1 || end < start) throw new Error('no list');
    rows = JSON.parse(stdout.slice(start, end + 1));
  } catch {
    throw new Error('Could not read the project list from Cloudflare.');
  }
  return rows.map((row) => ({
    name: String(row['Project Name'] ?? ''),
    domains: String(row['Project Domains'] ?? '')
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean),
  }));
}

/** The first .pages.dev domain of the named project, as an https URL, or null. */
export function productionUrl(projects, name) {
  const project = projects.find((p) => p.name === name);
  const domain = project?.domains.find((d) => d.endsWith('.pages.dev'));
  return domain ? `https://${domain}` : null;
}

export const listArgs = () => ['pages', 'project', 'list', '--json'];
// --force goes on create only; without it create fails (checked 12-01).
export const createArgs = (name) => ['pages', 'project', 'create', name, '--production-branch', 'main', '--force'];
export const deployArgs = (dist, name) => ['pages', 'deploy', dist, '--project-name', name, '--branch', 'main', '--commit-dirty=true'];
export const deleteArgs = (name) => ['pages', 'project', 'delete', name, '--yes'];

/** Runs the pinned wrangler from the scratch folder (it writes .wrangler/ into its cwd). Never rejects on a non-zero exit. */
export function wrangler(args) {
  mkdirSync(WRANGLER_SCRATCH, { recursive: true });
  return run(process.execPath, [wranglerEntry(), ...args], { cwd: WRANGLER_SCRATCH });
}

export function isNotLoggedIn(text) {
  return /not authenticated|wrangler login|CLOUDFLARE_API_TOKEN/i.test(text);
}
