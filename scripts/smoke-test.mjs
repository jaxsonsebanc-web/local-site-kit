#!/usr/bin/env node
// Usage: node scripts/smoke-test.mjs [--skip-scrape] [--skip-deploy]
// Proves the whole kit works: a real map search, a site built from the template, and a real deploy to your Cloudflare
// Pages under a throwaway name (lsk-smoke-xxxxxx), which is deleted at the end. Takes a few minutes.
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { configProblems, readConfig } from './lib/config.mjs';
import { deleteProject, deployDist } from './lib/deploy.mjs';
import { listArgs, parseProjectList, wrangler } from './lib/pages.mjs';
import { ROOT, WORKSPACE } from './lib/paths.mjs';
import { buildQueries } from './lib/queries.mjs';
import { failSoft, run } from './lib/run.mjs';
import { findScraper, runScraper, tradeLabels } from './lib/scraper.mjs';
import { TEMPLATE_DIR, copyTemplate } from './lib/sites.mjs';

export const SMOKE_PREFIX = 'lsk-smoke-';
const SMOKE_DIR = join(WORKSPACE, '.smoke');
const TRADES_PATH = join(ROOT, 'data', 'trades.json');
const SETUP = 'Run /setup first';
const DASHBOARD = 'https://dash.cloudflare.com → Workers & Pages';

/** A throwaway project name: lsk-smoke- plus six random lowercase letters or digits. */
export function smokeName() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) suffix += chars[randomInt(chars.length)];
  return `${SMOKE_PREFIX}${suffix}`;
}

/**
 * Removes the test project (only if it is in your list, and only if it starts with lsk-smoke-), then the smoke folder.
 * Resolves {deleted, warning, folderWarning}: each warning is a plain line when that part could not be removed, never
 * swallowed. The project is dealt with first, so a folder that will not delete cannot hide a leftover project.
 */
export async function cleanupSmoke({ project, smokeDir = SMOKE_DIR, wranglerImpl = wrangler, rmImpl = rm }) {
  if (project !== null && !project.startsWith(SMOKE_PREFIX)) {
    throw new Error(`Refusing to delete "${project}": a smoke-test project name starts with ${SMOKE_PREFIX}.`);
  }
  let deleted = false;
  let warning = null;
  if (project !== null) {
    try {
      const r = await wranglerImpl(listArgs());
      if (r.code !== 0) throw new Error('list failed');
      if (parseProjectList(r.stdout).some((p) => p.name === project)) {
        await deleteProject(project, wranglerImpl);
        deleted = true;
      }
    } catch {
      warning = `The test project ${project} could not be removed. You can delete it at ${DASHBOARD}.`;
    }
  }
  let folderWarning = null;
  try {
    await rmImpl(smokeDir, { recursive: true, force: true });
  } catch {
    folderWarning = `The test files in ${smokeDir} could not be removed. They do no harm; your partner can remove them.`;
  }
  return { deleted, warning, folderWarning };
}

/** The first trade in data/trades.json, or null when the list cannot be read. */
function firstTrade() {
  try {
    return tradeLabels(readFileSync(TRADES_PATH, 'utf8'))?.[0] ?? null;
  } catch {
    return null;
  }
}

/** Stage 1: one real search into the smoke folder. Returns the row count, or null after saying what went wrong. */
async function scrapeStage(cfg, trade) {
  const scraper = findScraper();
  if (!scraper) {
    failSoft('The map scraper is not installed yet.', 'Run: node scripts/get-scraper.mjs');
    return null;
  }
  const queriesPath = join(SMOKE_DIR, 'queries.txt');
  const logFile = join(SMOKE_DIR, 'scrape.log');
  const queries = buildQueries({ trades: [trade], places: [{ town: cfg.homeTown, state: cfg.state }] });
  await writeFile(queriesPath, queries.join('\n') + '\n');
  const { crashed, rows } = await runScraper({ scraper, queriesPath, resultsPath: join(SMOKE_DIR, 'raw.csv'), depth: 1, cwd: SMOKE_DIR, logFile });
  if (crashed) {
    // Cleanup deletes the smoke folder, so the log that explains the crash is kept beside it.
    const kept = join(WORKSPACE, 'smoke-scrape.log');
    await copyFile(logFile, kept).catch(() => {});
    failSoft(`The map search stopped with an error (details in ${kept}).`, 'Run /setup again. If it fails twice, tell your partner.');
    return null;
  }
  if (rows < 1) {
    failSoft('The map search found nothing.', 'Check your internet, then run /setup again. If it fails twice, tell your partner.');
    return null;
  }
  return rows;
}

/** Stage 2: copy the template, install, build and check it. Returns the site folder, or null after saying what went wrong. */
async function buildStage() {
  const dir = join(SMOKE_DIR, 'site');
  await copyTemplate(TEMPLATE_DIR, dir);
  const install = await run('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir });
  if (install.code !== 0) {
    failSoft("The site's packages did not install.", 'Check your internet, then run /setup again.');
    return null;
  }
  const check = await run('npm', ['run', 'check'], { cwd: dir });
  if (check.code !== 0) {
    failSoft('The test site did not build.', 'Run /setup again. If it fails twice, tell your partner.');
    return null;
  }
  return dir;
}

/** Stage 3: put the built test site on Cloudflare and check it is live. Returns true, or false after saying what went wrong. */
async function deployStage(dir, project) {
  const site = JSON.parse(readFileSync(join(dir, 'site.json'), 'utf8'));
  try {
    await deployDist({ distDir: join(dir, 'dist'), project, site, onWait: () => console.log('Waiting for the live site to update...') });
    return true;
  } catch (err) {
    if (err.code === 'not-logged-in') failSoft(err.message, 'Run /setup again to log in.');
    else if (err.code === 'verify') failSoft(err.message, 'Wait a minute, then run /setup again.');
    else failSoft(err.message ?? 'The test deploy failed.', 'Wait a minute and run it again. If it keeps failing, tell your partner.');
    return false;
  }
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({ options: { 'skip-scrape': { type: 'boolean' }, 'skip-deploy': { type: 'boolean' } } }));
  } catch {
    return failSoft('I did not understand one of the options you gave.', 'Run it like: node scripts/smoke-test.mjs');
  }

  let cfg;
  try {
    cfg = readConfig();
  } catch (err) {
    if (err.code === 'CONFIG_DAMAGED') return failSoft(err.message, 'Run /setup again.');
    throw err;
  }
  if (!cfg || configProblems(cfg).some((p) => p.setting === 'home')) return failSoft('Your home town is not saved yet.', SETUP);
  const trade = firstTrade();
  if (!trade) return failSoft('The list of trades to search could not be read.', 'Tell your partner.');

  // A leftover folder from an earlier run would stop the template copy.
  await rm(SMOKE_DIR, { recursive: true, force: true });
  await mkdir(SMOKE_DIR, { recursive: true });

  // Set before the deploy starts, so cleanup knows which project to look for even after a failed stage.
  let project = null;
  try {
    if (values['skip-scrape']) {
      console.log('- Map search skipped');
    } else {
      const rows = await scrapeStage(cfg, trade);
      if (rows === null) return;
      console.log(`✓ Map search found ${rows} ${rows === 1 ? 'place' : 'places'}`);
    }

    const dir = await buildStage();
    if (!dir) return;
    console.log('✓ Test site built and checked');

    if (values['skip-deploy']) {
      console.log('- Deploy skipped');
    } else {
      project = smokeName();
      if (!(await deployStage(dir, project))) return;
      console.log('✓ Test site went live and passed the live check');
    }
  } finally {
    const { deleted, warning, folderWarning } = await cleanupSmoke({ project });
    if (warning) console.log(`! ${warning}`);
    else if (deleted) console.log('✓ Test project deleted from Cloudflare');
    if (folderWarning) console.log(`! ${folderWarning}`);
    else console.log('✓ Test files removed');
    // A leftover project or folder is a failure for whoever reads the exit code, even when every stage passed.
    if (warning || folderWarning) process.exitCode = 1;
  }
}

// Run only when this file is executed directly, so tests can import it.
// Everything here may have used the network, so it ends with failSoft, never process.exit().
if (import.meta.main) {
  try {
    await main();
  } catch {
    failSoft('Something went wrong during the test run.', 'Run /setup again. If it fails twice, tell your partner.');
  }
}
