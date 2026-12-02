#!/usr/bin/env node
// Usage: node scripts/deploy-site.mjs <slug>
// Puts the built site (dist/) on your Cloudflare Pages as project <slug>, checks the live address, and records it
// in workspace/sites/index.csv. Prints "LIVE <url>" only after the live check passes.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { SITES_INDEX } from './lib/paths.mjs';
import { fail, failSoft } from './lib/run.mjs';
import { deployDist } from './lib/deploy.mjs';
import { upsertSiteIndex } from './lib/site-index.mjs';
import { requireSite } from './lib/sites.mjs';

const USAGE = 'Run it like: node scripts/deploy-site.mjs bobs-lawn-care';
const waiting = () => console.log('Waiting for the live site to update...');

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
  const distDir = join(dir, 'dist');
  if (!existsSync(join(distDir, 'index.html')) || !existsSync(join(distDir, 'lsk-build.txt'))) {
    return fail("This site hasn't been built yet.", `Run: node scripts/check-site.mjs ${slug}`);
  }
  const site = JSON.parse(readFileSync(join(dir, 'site.json'), 'utf8'));

  // Everything from here on may have used the network, so it ends with failSoft, never process.exit().
  let url;
  try {
    ({ url } = await deployDist({ distDir, project: slug, site, onWait: waiting }));
  } catch (err) {
    if (err.code === 'not-logged-in') return failSoft(err.message, 'Run /setup again to log in.');
    if (err.code === 'verify') {
      for (const f of err.failures) console.error(`  - ${f}`);
      return failSoft(err.message, `Wait a minute, then run: node scripts/verify-live.mjs ${slug}`);
    }
    return failSoft(err.message, 'Wait a minute and run it again. If it keeps failing, tell your partner.');
  }
  recordLive(slug, site, url);
}

/**
 * Says the site is live, then saves its row in sites/index.csv. The site is live whatever happens to the file
 * (Excel locks an open CSV), so the LIVE line comes first and a write error only changes the ending.
 */
export function recordLive(slug, site, url, { indexPath = SITES_INDEX, upsert = upsertSiteIndex } = {}) {
  console.log('✓ The site is on Cloudflare and passed the live check.');
  console.log(`LIVE ${url}`);
  try {
    upsert(indexPath, { slug, name: site.name, url, project: slug, deployedAt: new Date().toISOString() });
  } catch (err) {
    const locked = err.code === 'EBUSY' || err.code === 'EPERM';
    failSoft(
      "The site is live, but I couldn't update sites/index.csv.",
      locked ? `Close index.csv in Excel, then run: node scripts/deploy-site.mjs ${slug}` : 'Tell your partner.',
    );
  }
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch {
    failSoft('Something went wrong while deploying the site.', 'Tell your partner.');
  }
}
