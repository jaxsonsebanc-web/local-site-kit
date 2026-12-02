#!/usr/bin/env node
// Usage: node scripts/doctor.mjs
// Checks that everything the kit needs is installed and logged in. Prints one line per check, then a summary.
// Exits 1 when any check fails (a warning does not count), so /setup can read the result.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { configProblems, readConfig } from './lib/config.mjs';
import { compareVersions, formatChecklist, isWranglerLoggedIn, pathWarnings, summarize } from './lib/doctor.mjs';
import { ROOT, scraperPath } from './lib/paths.mjs';
import { wrangler } from './lib/pages.mjs';
import { fail, run } from './lib/run.mjs';
import { SCRAPER_VERSION, SHA256, installedOk } from './get-scraper.mjs';

const MIN_NODE = '22.23.4';
const SETUP_MD = 'see SETUP.md';
const SETUP_CMD = 'run /setup';

/** Runs one check. A check that throws has failed; it never stops the others. */
async function check(name, fix, test) {
  let ok = false;
  try {
    ok = Boolean(await test());
  } catch {
    ok = false;
  }
  return { name, ok, fix };
}

/** True when the command starts and exits 0. */
async function exitsZero(cmd, args) {
  return (await run(cmd, args)).code === 0;
}

/** True when the installed wrangler is the version the kit's package.json pins. */
function wranglerPinned() {
  const pinned = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).dependencies.wrangler;
  const pkg = JSON.parse(readFileSync(join(ROOT, 'node_modules', 'wrangler', 'package.json'), 'utf8'));
  return pkg.version === pinned;
}

async function browserInstalled() {
  const { chromium } = await import('playwright');
  return existsSync(chromium.executablePath());
}

function areaSaved() {
  const cfg = readConfig();
  return cfg !== null && configProblems(cfg).length === 0;
}

async function cloudflareLogin() {
  const r = await wrangler(['whoami']);
  return isWranglerLoggedIn(`${r.stdout}\n${r.stderr}`);
}

async function gitNameSet() {
  const r = await run('git', ['config', '--global', 'user.email']);
  return r.code === 0 && r.stdout.trim() !== '';
}

function folderCheck() {
  const [warning] = pathWarnings(ROOT);
  return { name: 'Kit folder location', ok: !warning, warn: true, fix: warning };
}

async function main() {
  const checks = await Promise.all([
    check(`Node ${MIN_NODE} or newer`, SETUP_MD, () => compareVersions(process.versions.node, MIN_NODE) >= 0),
    check('Git', SETUP_MD, () => exitsZero('git', ['--version'])),
    check('GitHub CLI', SETUP_MD, () => exitsZero('gh', ['--version'])),
    check('Kit packages', 'npm install', wranglerPinned),
    check('Screenshot browser', 'npx playwright install chromium', browserInstalled),
    check(`Map scraper ${SCRAPER_VERSION}`, 'node scripts/get-scraper.mjs', () => installedOk(scraperPath(), SHA256)),
    check('Design skill', 'node scripts/get-impeccable.mjs', () => existsSync(join(ROOT, '.claude', 'skills', 'impeccable', 'SKILL.md'))),
    check('Your area saved', SETUP_CMD, areaSaved),
    check('Cloudflare login', SETUP_CMD, cloudflareLogin),
    check('GitHub login', SETUP_CMD, () => exitsZero('gh', ['auth', 'status'])),
    check('Git name for commits', 'node scripts/git-identity.mjs', gitNameSet),
    Promise.resolve(folderCheck()),
  ]);

  console.log(formatChecklist(checks));
  // A warning (warn: true) never fails the check-up.
  const { exitCode, closingLine } = summarize(checks);
  process.exitCode = exitCode;
  console.log(closingLine);
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    fail('The check-up could not finish.', 'Run it again. If it fails twice, tell your partner.');
  }
}
