#!/usr/bin/env node
// Usage: node scripts/verify-live.mjs <slug>
// Checks that the deployed site is really live: right page, this build, noindexed. The address comes from
// workspace/sites/index.csv, or else from your Cloudflare project list.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readCsvObjects } from './lib/csv.mjs';
import { SITES_INDEX } from './lib/paths.mjs';
import { isNotLoggedIn, listArgs, parseProjectList, productionUrl, wrangler } from './lib/pages.mjs';
import { fail, failSoft } from './lib/run.mjs';
import { requireSite } from './lib/sites.mjs';
import { verifyLive } from './lib/verify.mjs';

const USAGE = 'Run it like: node scripts/verify-live.mjs bobs-lawn-care';
const waiting = () => console.log('Waiting for the live site to update...');

/** The recorded address for the slug, or the one on Cloudflare, or null. Throws an Error with a plain message. */
async function findUrl(slug) {
  const row = existsSync(SITES_INDEX) ? readCsvObjects(SITES_INDEX).find((r) => r.slug === slug && r.url) : null;
  if (row) return row.url;
  const r = await wrangler(listArgs());
  if (r.code !== 0) {
    const loggedOut = isNotLoggedIn(`${r.stdout}\n${r.stderr}`);
    throw Object.assign(new Error(loggedOut ? "Cloudflare isn't logged in on this computer." : 'Cloudflare could not list your projects.'), {
      code: loggedOut ? 'not-logged-in' : 'wrangler',
    });
  }
  return productionUrl(parseProjectList(r.stdout), slug);
}

async function main() {
  let positionals;
  try {
    ({ positionals } = parseArgs({ allowPositionals: true }));
    if (positionals.length !== 1) throw new Error('one name');
  } catch {
    return fail('I did not understand what you gave me.', USAGE);
  }
  const slug = positionals[0];
  const dir = requireSite(slug);
  const buildFile = join(dir, 'dist', 'lsk-build.txt');
  if (!existsSync(buildFile)) return fail("This site hasn't been built yet.", `Run: node scripts/check-site.mjs ${slug}`);
  const buildId = readFileSync(buildFile, 'utf8').trim();
  const site = JSON.parse(readFileSync(join(dir, 'site.json'), 'utf8'));

  // From here on the network may have been used, so every ending is failSoft, never process.exit().
  let url;
  try {
    url = await findUrl(slug);
  } catch (err) {
    if (err.code === 'not-logged-in') return failSoft(err.message, 'Run /setup again to log in.');
    return failSoft(err.message, 'Wait a minute and run it again. If it keeps failing, tell your partner.');
  }
  if (!url) return failSoft("This site isn't on Cloudflare yet.", `Run: node scripts/deploy-site.mjs ${slug}`);
  const result = await verifyLive(url, site, { buildId, onWait: waiting });
  if (!result.ok) {
    for (const f of result.failures) console.error(`  - ${f}`);
    return failSoft('The site did not pass the live check.', 'Wait a minute, then run this again. If it still fails, run: node scripts/deploy-site.mjs ' + slug);
  }
  console.log('✓ The live site passed the check.');
  console.log(`LIVE ${url}`);
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    failSoft('Something went wrong while checking the live site.', 'Tell your partner.');
  }
}
