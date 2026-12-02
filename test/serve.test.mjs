import { test } from 'node:test';
import { equal, match } from 'node:assert/strict';
import { request } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serveDir } from '../scripts/lib/serve.mjs';

/** GETs a raw path, which fetch() would tidy up (it turns /../x into /x). */
function get(base, path) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    const req = request({ hostname, port, path, method: 'GET' }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function withSite(fn) {
  const root = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  const dir = join(root, 'dist');
  try {
    await mkdir(join(dir, 'x'), { recursive: true });
    await writeFile(join(dir, 'index.html'), '<h1>home</h1>');
    await writeFile(join(dir, 'x', 'index.html'), '<h1>x page</h1>');
    await writeFile(join(dir, 'style.css'), 'a{}');
    await writeFile(join(dir, 'a b.txt'), 'spaced');
    await writeFile(join(root, 'secret.txt'), 'secret');
    const server = await serveDir(dir);
    try {
      await fn(server.url);
    } finally {
      await server.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('serveDir serves index.html at / and at a folder path', () =>
  withSite(async (url) => {
    const home = await get(url, '/');
    equal(home.status, 200);
    match(home.type, /^text\/html/);
    equal(home.body, '<h1>home</h1>');
    equal((await get(url, '/x/')).body, '<h1>x page</h1>');
    equal((await get(url, '/x')).body, '<h1>x page</h1>');
  }));

test('serveDir sets a content type from the file extension and decodes the path', () =>
  withSite(async (url) => {
    match((await get(url, '/style.css')).type, /^text\/css/);
    equal((await get(url, '/a%20b.txt')).body, 'spaced');
  }));

test('serveDir answers 404 for a missing file', () =>
  withSite(async (url) => {
    equal((await get(url, '/nope')).status, 404);
  }));

test('serveDir answers 404 for path traversal, plain, encoded or with backslashes', () =>
  withSite(async (url) => {
    for (const path of ['/../package.json', '/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/..\\secret.txt', '/%2e%2e%5csecret.txt']) {
      const r = await get(url, path);
      equal(r.status, 404, path);
      equal(r.body.includes('secret'), false, path);
    }
  }));
