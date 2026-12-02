#!/usr/bin/env node
// Usage: node scripts/check-links.mjs
// A maintainer tool: GETs every http(s) link in the kit's .md files and prints "<status> <url>" for each, or
// "ERR <url> <reason>". Exits 1 when any link answers 4xx or 5xx or cannot be reached.
// The files are the ones git tracks or would track, so node_modules/ and workspace/ are never read.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/paths.mjs';
import { failSoft, run } from './lib/run.mjs';

const USER_AGENT = 'local-site-kit-link-check';
const TIMEOUT_MS = 20000;
const AT_ONCE = 6;
// The names set aside for examples and tests (RFC 2606): example.com/.net/.org and the .example, .test and
// .invalid endings.
const RESERVED = /(^|\.)(example\.(com|net|org)|example|test|invalid)$/;

/** The http(s) links in a text, in order, each page once: no #fragment, no placeholders, no local or example addresses. */
export function extractLinks(text) {
  const seen = new Set();
  for (const [match] of String(text).matchAll(/https?:\/\/[^\s()[\]"'`]+/g)) {
    const url = match.replace(/[).,;:'"`*>]+$/, '');
    if (/[<{]/.test(url)) continue;
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') continue;
    if (RESERVED.test(parsed.hostname)) continue; // a sample's made-up address, never a real page
    seen.add(url.replace(/#.*$/, ''));
  }
  return [...seen];
}

/** The kit's .md files: tracked, plus new files git doesn't ignore. */
async function markdownFiles() {
  // -z: each path as it is, ended by a NUL. Without it, git quotes a path with non-ASCII letters in it.
  const r = await run('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.md'], { cwd: ROOT });
  if (r.code !== 0) throw new Error(`git ls-files failed: ${r.stderr.trim()}`);
  return r.stdout.split('\0').filter(Boolean);
}

/** One GET, following redirects. Resolves to "<status> <url>" or "ERR <url> <reason>", and whether it passed. */
async function checkLink(url) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await res.body?.cancel();
    return { line: `${res.status} ${url}`, ok: res.status < 400 };
  } catch (err) {
    const reason = err?.name === 'TimeoutError' ? `no answer in ${TIMEOUT_MS / 1000} s` : (err?.cause?.code ?? err?.message ?? String(err));
    return { line: `ERR ${url} ${reason}`, ok: false };
  }
}

async function main() {
  const links = new Set();
  for (const file of await markdownFiles()) {
    for (const url of extractLinks(readFileSync(join(ROOT, file), 'utf8'))) links.add(url);
  }
  const queue = [...links];
  let failed = 0;
  const worker = async () => {
    while (queue.length > 0) {
      const { line, ok } = await checkLink(queue.shift());
      console.log(line);
      if (!ok) failed++;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  console.log(`${links.size} links checked, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

// Run only when this file is executed directly, so tests can import it.
if (import.meta.main) {
  try {
    await main();
  } catch (err) {
    // fetch may have run, so set the exit code instead of exiting (process.exit can abort Node on Windows here).
    failSoft('The link check could not finish.', `Fix this, then run it again: ${err?.message ?? err}`);
  }
}
