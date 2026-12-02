#!/usr/bin/env node
// Usage: node scripts/check-site.mjs <slug>
// Builds the site and runs its checks (npm run check inside the site). Exits with the check's own code.
import { parseArgs } from 'node:util';
import { fail, run } from './lib/run.mjs';
import { requireSite } from './lib/sites.mjs';

const USAGE = 'Run it like: node scripts/check-site.mjs bobs-lawn-care';

async function main() {
  let positionals;
  try {
    ({ positionals } = parseArgs({ allowPositionals: true }));
    if (positionals.length !== 1) throw new Error('one name');
  } catch {
    return fail('I did not understand what you gave me.', USAGE);
  }
  const dir = requireSite(positionals[0]);
  const r = await run('npm', ['run', 'check'], { cwd: dir, inherit: true });
  if (r.code === -1) return fail('The check could not start.', 'Run /setup again to make sure Node and npm are installed.');
  process.exitCode = r.code;
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    fail('Something went wrong while checking the site.', USAGE);
  }
}
