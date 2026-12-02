// Puts a built dist/ on Cloudflare Pages and proves it is live.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createArgs, deleteArgs, deployArgs, isNotLoggedIn, listArgs, parseProjectList, productionUrl, wrangler } from './pages.mjs';
import { verifyLive } from './verify.mjs';

/** An Error with a plain message. code is 'not-logged-in', 'wrangler' or 'verify'; a verify error also has url and failures. */
export class DeployError extends Error {
  constructor(message, code, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

async function step(wranglerImpl, args, what) {
  const r = await wranglerImpl(args);
  if (r.code === 0) return r;
  if (isNotLoggedIn(`${r.stdout}\n${r.stderr}`)) throw new DeployError("Cloudflare isn't logged in on this computer.", 'not-logged-in');
  throw new DeployError(`Cloudflare could not ${what}.`, 'wrangler');
}

/**
 * List projects, create ours if missing, deploy, list again for the URL, then verifyLive against dist's build id.
 * Resolves {url}. Throws a DeployError on any failure. wranglerImpl and verifyImpl are for tests.
 */
export async function deployDist({ distDir, project, site, onWait, wranglerImpl = wrangler, verifyImpl = verifyLive }) {
  const buildId = readFileSync(join(distDir, 'lsk-build.txt'), 'utf8').trim();
  const before = parseProjectList((await step(wranglerImpl, listArgs(), 'list your projects')).stdout);
  if (!before.some((p) => p.name === project)) await step(wranglerImpl, createArgs(project), 'create the project');
  await step(wranglerImpl, deployArgs(distDir, project), 'upload the site');
  const after = parseProjectList((await step(wranglerImpl, listArgs(), 'list your projects')).stdout);
  const url = productionUrl(after, project);
  if (!url) throw new DeployError('Cloudflare did not give the site an address.', 'wrangler');
  const result = await verifyImpl(url, site, { buildId, onWait });
  if (!result.ok) throw new DeployError('The site deployed but did not pass the live check.', 'verify', { url, failures: result.failures });
  return { url };
}

/** Deletes a Pages project. Throws a DeployError when Cloudflare refuses. */
export async function deleteProject(name, wranglerImpl = wrangler) {
  await step(wranglerImpl, deleteArgs(name), 'delete the project');
}
