#!/usr/bin/env node
// Usage: node scripts/design.mjs <slug> <impeccable command> [options…]
// Runs the design skill's launcher (impeccable) with workspace/sites/<slug> as its working folder, from the kit
// folder. Several of its commands read PRODUCT.md or write files "here" (concept-seed, font-fetch, detect…), so
// run straight from the kit folder they miss the site; this runs them in it, with no cd and no "..".
// Prints whatever impeccable prints and ends with its exit code.
import { spawn as nodeSpawn } from 'node:child_process';
import { existsSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, SITES_DIR } from './lib/paths.mjs';
import { fail } from './lib/run.mjs';
import { requireSite, siteDir } from './lib/sites.mjs';

const USAGE = 'Run it like: node scripts/design.mjs bobs-lawn-care concept-seed --scope direction --mode persuade';

/** The launcher impeccable installs: the .cmd one on Windows (PowerShell has no sh), the sh one elsewhere. */
export function launcherPath(platform = process.platform, root = ROOT) {
  const dir = join(root, '.claude', 'skills', 'impeccable', 'scripts');
  return join(dir, platform === 'win32' ? 'impeccable.cmd' : 'impeccable');
}

/**
 * What to start. Node can't start a .cmd file without cmd, so on Windows each argument is quoted for cmd, which
 * passes it to impeccable whole, spaces included. A quote, a %, a line break or a trailing backslash would not
 * pass through intact, so those throw. /v:off keeps a ! literal even where the registry turns cmd's delayed
 * expansion on: /d skips AutoRun commands but not that setting.
 */
export function launchSpec({ platform = process.platform, launcher, args, cwd, comspec = process.env.ComSpec || 'cmd.exe' }) {
  const stdio = ['ignore', 'inherit', 'inherit'];
  if (platform !== 'win32') return { file: launcher, args, options: { cwd, stdio } };
  for (const a of args) {
    if (/["%\r\n]/.test(a) || a.endsWith('\\')) throw new Error(`The design skill can't pass ${JSON.stringify(a)} through Windows.`);
  }
  const line = [launcher, ...args].map((a) => `"${a}"`).join(' ');
  return { file: comspec, args: ['/d', '/v:off', '/s', '/c', `"${line}"`], options: { cwd, stdio, windowsVerbatimArguments: true, windowsHide: true } };
}

/**
 * Runs one impeccable command in the site's folder. Resolves to its exit code, null when a signal stopped it,
 * or -1 when it would not start. Throws on a bad slug.
 */
export function design({ slug, args, sitesDir = SITES_DIR, spawn = nodeSpawn, platform = process.platform, root = ROOT }) {
  const cwd = siteDir(slug, sitesDir);
  const spec = launchSpec({ platform, launcher: launcherPath(platform, root), args, cwd });
  return new Promise((resolve) => {
    const child = spawn(spec.file, spec.args, spec.options);
    child.on('error', () => resolve(-1));
    child.on('close', (code) => resolve(code));
  });
}

/** The next step when launchSpec refuses an argument: it names every kind it refuses. */
export const UNSAFE_NEXT = 'Write that part without quotes, % signs or line breaks, and not ending in a \\, or ask your partner.';

/**
 * What to say once the command is over. -1 (it would not start) and null (a signal stopped it) are problems.
 * Any other non-zero code is impeccable's own answer (detect ends with 2 when it finds something), so it passes
 * through with one next step and no ✖.
 */
export function afterRun(code) {
  if (code === -1) return { problem: ['The design skill would not start.', 'Run node scripts/get-impeccable.mjs, then try again.'] };
  if (code === null) return { problem: ['The design command was stopped before it finished.', 'Run the same command again. If it stops again, ask your partner.'] };
  if (code !== 0) return { next: `→ The design skill ended with code ${code}: read what it printed above and do what it says, unless /build-site says otherwise.`, exitCode: code };
  return { exitCode: 0 };
}

async function main() {
  const [slug, ...args] = process.argv.slice(2);
  requireSite(slug);
  if (args.length === 0) return fail('Tell me which design command to run.', USAGE);
  if (!existsSync(launcherPath())) return fail('The design skill is not installed.', 'Run node scripts/get-impeccable.mjs, then try again.');
  let code;
  try {
    code = await design({ slug, args });
  } catch (err) {
    return fail(err.message, UNSAFE_NEXT);
  }
  const after = afterRun(code);
  if (after.problem) return fail(...after.problem);
  if (after.next) writeSync(2, `${after.next}\n`);
  process.exitCode = after.exitCode;
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    fail('Something went wrong while running the design skill.', USAGE);
  }
}
