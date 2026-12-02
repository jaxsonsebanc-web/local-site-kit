#!/usr/bin/env node
// Usage: node scripts/get-impeccable.mjs
// Installs the pinned design skill into this kit folder (.claude/), and does nothing if it is already there.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { IMPECCABLE_VERSION, impeccableArgs, newClaudePaths } from './lib/doctor.mjs';
import { ROOT } from './lib/paths.mjs';
import { fail, run } from './lib/run.mjs';

const SKILL_FILE = join(ROOT, '.claude', 'skills', 'impeccable', 'SKILL.md');
// Kept under ROOT (not LSK_WORKSPACE): the skill installs once per kit folder, into ROOT/.claude.
const MARKER = join(ROOT, 'workspace', '.impeccable-version');
const AGAIN = 'Check your internet, then run /setup again.';

function installedVersion() {
  try {
    return readFileSync(MARKER, 'utf8').trim();
  } catch {
    return null;
  }
}

async function main() {
  if (existsSync(SKILL_FILE) && installedVersion() === IMPECCABLE_VERSION) {
    console.log(`✓ Design skill ${IMPECCABLE_VERSION} already installed`);
    return;
  }

  const statusBefore = await run('git', ['status', '--porcelain'], { cwd: ROOT });
  console.log('Installing the design skill. This takes about a minute.');
  const r = await run('npx', impeccableArgs(), { cwd: ROOT });
  if (r.code !== 0 || !existsSync(SKILL_FILE)) return fail('The design skill did not install.', AGAIN);

  // The skill's folders are gitignored. A .claude/ path that is new after the install is one git would track.
  // Paths that were already there (your own edits) are not the install's doing.
  const statusAfter = await run('git', ['status', '--porcelain'], { cwd: ROOT });
  if (statusBefore.code !== 0 || statusAfter.code !== 0) {
    console.log("! Couldn't run the git check on the kit folder; skipped it.");
  } else if (newClaudePaths(statusBefore.stdout, statusAfter.stdout).length > 0) {
    return fail('The design skill wrote files git would track.', 'Tell your partner.');
  }

  mkdirSync(dirname(MARKER), { recursive: true });
  writeFileSync(MARKER, IMPECCABLE_VERSION + '\n');
  console.log(`✓ Design skill ${IMPECCABLE_VERSION} installed`);
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    fail('The design skill could not be installed.', AGAIN);
  }
}
