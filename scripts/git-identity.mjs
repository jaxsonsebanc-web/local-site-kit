#!/usr/bin/env node
// Usage: node scripts/git-identity.mjs
// Gives git a name for commits, from your GitHub login, unless one is already set. Changes git's global settings only.
import { noreplyEmail, parseGhUser } from './lib/doctor.mjs';
import { fail, run } from './lib/run.mjs';

const AGAIN = 'Run /setup again. If it fails twice, tell your partner.';

async function main() {
  const current = await run('git', ['config', '--global', 'user.email']);
  if (current.code === 0 && current.stdout.trim()) {
    console.log('✓ Git name already set');
    return;
  }

  const gh = await run('gh', ['api', 'user']);
  if (gh.code !== 0) return fail("GitHub isn't logged in on this computer.", 'Run /setup again to log in.');
  const user = parseGhUser(gh.stdout);
  if (!user) return fail('GitHub did not say who you are.', AGAIN);

  const name = await run('git', ['config', '--global', 'user.name', user.login]);
  const email = await run('git', ['config', '--global', 'user.email', noreplyEmail(user.id, user.login)]);
  if (name.code !== 0 || email.code !== 0) return fail('Git would not save your name.', AGAIN);
  console.log('✓ Git name set from your GitHub login');
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    fail('Something went wrong while setting your git name.', AGAIN);
  }
}
