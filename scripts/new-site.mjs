#!/usr/bin/env node
// Usage: node scripts/new-site.mjs <slug> [--lead <id>]
// Makes workspace/sites/<slug>: a copy of the template with site.json filled in from the lead (when given),
// its own git repo, its tools installed and a first commit.
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { findLeads, listRunDirs } from './lib/leads.mjs';
import { run, fail } from './lib/run.mjs';
import { TEMPLATE_DIR, copyTemplate, prefillSiteJson, siteDir, slugOrFail } from './lib/sites.mjs';

const USAGE = 'Run it like: node scripts/new-site.mjs bobs-lawn-care --lead 5555550142';

/** The last few lines of a failed command's output, so the person has something to show. */
function tail(result) {
  return (result.stderr || result.stdout).trim().split('\n').slice(-8).join('\n');
}

async function hasGitIdentity() {
  const r = await run('git', ['config', '--global', 'user.email']);
  return r.code === 0 && r.stdout.trim() !== '';
}

function findCandidate(id) {
  if (!/^\d{10}$/.test(id)) return fail(`"${id}" is not a business id.`, 'An id is the 10 digits of its phone number, like 5555550142.');
  const match = findLeads(id, listRunDirs()).find((m) => m.candidate.id === id);
  if (!match) return fail(`No business has the id ${id}.`, 'Run node scripts/lead-info.mjs --find "<name or phone>" to look it up.');
  return match.candidate;
}

async function main() {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({
      options: { lead: { type: 'string' }, 'no-install': { type: 'boolean' } },
      allowPositionals: true,
    }));
    if (positionals.length !== 1) throw new Error('one name');
  } catch {
    return fail('I did not understand what you gave me.', USAGE);
  }
  const slug = slugOrFail(positionals[0]);
  const dir = siteDir(slug);
  if (existsSync(dir)) return fail(`A site called "${slug}" already exists.`, 'To change it, run /build-site again with what to change.');
  if (!(await hasGitIdentity())) return fail("Git doesn't know who you are yet.", 'Run /setup again; it sets this up.');
  const candidate = values.lead === undefined ? null : findCandidate(values.lead);

  try {
    await makeSiteFolder({ dir, slug, candidate, install: !values['no-install'] });
  } catch (err) {
    if (err.detail !== undefined) {
      process.stderr.write(`${err.detail}\n`);
      return fail(`Making the site folder stopped at ${err.message}.`, 'Check your internet connection, then run it again.');
    }
    throw err;
  }
  console.log(`✓ Site folder ready: workspace/sites/${slug}`);
}

/**
 * Copies the template to dir, fills in site.json, makes the git repo, installs the site's tools (when install is
 * true) and makes the first commit. copy is swappable so tests can make the copy fail.
 */
export async function makeSiteFolder({ dir, slug, candidate, install, copy = copyTemplate }) {
  await mkdir(dirname(dir), { recursive: true });
  // Checked here, outside the try, so the cleanup below only ever deletes a folder this call made.
  if (existsSync(dir)) throw new Error(`${dir} already exists`);
  try {
    // Inside the try: a copy that stops partway leaves a half-made folder, and the cleanup below takes it away.
    await copy(TEMPLATE_DIR, dir);
    const file = join(dir, 'site.json');
    const site = prefillSiteJson(JSON.parse(await readFile(file, 'utf8')), candidate);
    await writeFile(file, JSON.stringify(site, null, 2) + '\n');

    const init = await run('git', ['init', '-b', 'main'], { cwd: dir });
    if (init.code !== 0) throw Object.assign(new Error('git init'), { detail: tail(init) });
    if (install) {
      console.log('Installing the site tools. This takes a minute or two...');
      const result = await run('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir });
      if (result.code !== 0) throw Object.assign(new Error('npm install'), { detail: tail(result) });
    }
    const add = await run('git', ['add', '-A'], { cwd: dir });
    const commit = add.code === 0 ? await run('git', ['commit', '-m', `Start ${site.name || slug} site from local-site-kit`], { cwd: dir }) : add;
    if (commit.code !== 0) throw Object.assign(new Error('git commit'), { detail: tail(commit) });
  } catch (err) {
    // Take the half-made folder away, so running this again starts clean instead of saying the site exists.
    await rm(dir, { recursive: true, force: true });
    throw err;
  }
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    fail('Something went wrong while making the site folder.', USAGE);
  }
}
