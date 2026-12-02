import { test } from 'node:test';
import { equal, deepEqual, rejects } from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deployDist } from '../scripts/lib/deploy.mjs';

const site = { name: 'Joes Lawn', phone: '(555) 555-0100', demo: true };
const list = (rows) => `banner\n${JSON.stringify(rows)}`;
const row = { 'Project Name': 'joes-lawn', 'Project Domains': 'joes-lawn-7xq.pages.dev' };

// A fake wrangler that answers by sub-command and records every call.
function fakeWrangler({ lists, deployCode = 0 }) {
  const calls = [];
  let n = 0;
  const impl = async (args) => {
    calls.push(args.slice(0, args[1] === 'deploy' ? 2 : 3).join(' '));
    if (args[1] === 'project' && args[2] === 'list') return { code: 0, stdout: list(lists[Math.min(n++, lists.length - 1)]), stderr: '' };
    if (args[1] === 'deploy') {
      return { code: deployCode, stdout: '', stderr: deployCode ? 'You are not authenticated. Please run `wrangler login`.' : '' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };
  impl.calls = calls;
  return impl;
}

async function distFolder() {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  await mkdir(join(dir, 'dist'));
  await writeFile(join(dir, 'dist', 'lsk-build.txt'), 'b1');
  return dir;
}
const okVerify = async () => ({ ok: true, failures: [], attempts: 1 });

test('deployDist creates a missing project, deploys, then reads the url', async () => {
  const dir = await distFolder();
  try {
    const w = fakeWrangler({ lists: [[], [row]] });
    const r = await deployDist({ distDir: join(dir, 'dist'), project: 'joes-lawn', site, wranglerImpl: w, verifyImpl: okVerify });
    equal(r.url, 'https://joes-lawn-7xq.pages.dev');
    deepEqual(w.calls, ['pages project list', 'pages project create', 'pages deploy', 'pages project list']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('deployDist skips create when the project exists', async () => {
  const dir = await distFolder();
  try {
    const w = fakeWrangler({ lists: [[row]] });
    await deployDist({ distDir: join(dir, 'dist'), project: 'joes-lawn', site, wranglerImpl: w, verifyImpl: okVerify });
    deepEqual(w.calls, ['pages project list', 'pages deploy', 'pages project list']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('deployDist says when Cloudflare is not logged in', async () => {
  const dir = await distFolder();
  try {
    const w = fakeWrangler({ lists: [[row]], deployCode: 1 });
    await rejects(
      deployDist({ distDir: join(dir, 'dist'), project: 'joes-lawn', site, wranglerImpl: w, verifyImpl: okVerify }),
      (err) => err.code === 'not-logged-in' && /logged in/.test(err.message),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('deployDist says not logged in when wrangler asks for CLOUDFLARE_API_TOKEN', async () => {
  const dir = await distFolder();
  try {
    const wranglerImpl = async () => ({
      code: 1,
      stdout: '',
      stderr: "\x1b[31mIn a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN environment variable for wrangler to work.\x1b[0m",
    });
    await rejects(
      deployDist({ distDir: join(dir, 'dist'), project: 'joes-lawn', site, wranglerImpl, verifyImpl: okVerify }),
      (err) => err.code === 'not-logged-in',
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('deployDist reports the failed checks when the live check fails', async () => {
  const dir = await distFolder();
  try {
    const w = fakeWrangler({ lists: [[row]] });
    const verifyImpl = async () => ({ ok: false, failures: ['The page answered with 404.'], attempts: 6 });
    await rejects(
      deployDist({ distDir: join(dir, 'dist'), project: 'joes-lawn', site, wranglerImpl: w, verifyImpl }),
      (err) => err.code === 'verify' && err.failures[0] === 'The page answered with 404.' && err.url === 'https://joes-lawn-7xq.pages.dev',
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
