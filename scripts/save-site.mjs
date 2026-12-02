#!/usr/bin/env node
// Usage: node scripts/save-site.mjs <slug> "<what changed>" [--push]
// Saves everything new in the site's folder as one git commit. Nothing new means nothing happens.
// With --push, also sends it to the site's GitHub copy when it has one.
// `git add -A` is fine here: it runs only inside workspace/sites/<slug>, the site's own repo.
import { parseArgs } from 'node:util';
import { fail, run } from './lib/run.mjs';
import { requireSite } from './lib/sites.mjs';

const USAGE = 'Run it like: node scripts/save-site.mjs bobs-lawn-care "Add the photos" --push';

/** The last few lines of a failed command's output. */
function tail(result) {
  return (result.stderr || result.stdout).trim().split('\n').slice(-8).join('\n');
}

async function git(dir, args, what) {
  const r = await run('git', args, { cwd: dir });
  if (r.code !== 0) {
    process.stderr.write(`${tail(r)}\n`);
    return fail(`Saving stopped at ${what}.`, 'Show the lines above to your partner.');
  }
  return r;
}

async function main() {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({ options: { push: { type: 'boolean' } }, allowPositionals: true }));
    if (positionals.length !== 2 || positionals[1].trim() === '') throw new Error('a name and a message');
  } catch {
    return fail('I did not understand what you gave me.', USAGE);
  }
  const [slug, message] = positionals;
  const dir = requireSite(slug);

  await git(dir, ['add', '-A'], 'collecting the changes');
  const status = await git(dir, ['status', '--porcelain'], 'looking for changes');
  if (status.stdout.trim() === '') {
    console.log('✓ Nothing new to save.');
  } else {
    await git(dir, ['commit', '-m', message], 'saving the changes');
    console.log(`✓ Saved: ${message}`);
  }

  if (values.push) {
    const origin = await run('git', ['remote', 'get-url', 'origin'], { cwd: dir });
    if (origin.code !== 0) {
      console.log('! This site has no GitHub copy yet, so nothing was sent.');
      return;
    }
    await git(dir, ['push', 'origin', 'main'], 'sending it to GitHub');
    console.log('✓ Sent to GitHub.');
  }
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    fail('Something went wrong while saving the site.', USAGE);
  }
}
