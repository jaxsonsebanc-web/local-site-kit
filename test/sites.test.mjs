import { test } from 'node:test';
import { deepEqual, equal, match, ok, throws } from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { copyTemplate, nextPhotoNumber, photoExtension, prefillSiteJson, shotStamp, siteDir } from '../scripts/lib/sites.mjs';
import { serveDir } from '../scripts/lib/serve.mjs';
import { makeSiteFolder } from '../scripts/new-site.mjs';
import { run } from '../scripts/lib/run.mjs';
import { cand, makeRun } from './fixtures/make-run.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const script = (name) => join(ROOT, 'scripts', name);
const TEMPLATE = join(ROOT, 'template');
const PIXEL = join(ROOT, 'test', 'fixtures', 'pixel.png');

const sample = () => JSON.parse(readFileSync(join(TEMPLATE, 'site.json'), 'utf8'));
const candidate = (o = {}) => ({
  id: '5555550142', name: 'Fake Mowing Co', category: 'Lawn care service', phone: '(555) 555-0142', town: 'Testville', state: 'IN',
  address: '1 Test St, Testville, IN 46000', rating: '4.500000', reviews: '12', website: '', kind: 'no_site', mapsLink: '', cid: '1', trade: 'lawn care', ...o,
});

/** A temp folder with a space and an accent in its name; cleaned up with async rm. */
async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** A git config file for tests, so they never depend on this machine's real identity. */
async function gitConfig(dir, withUser) {
  const file = join(dir, withUser ? 'gitconfig-user' : 'gitconfig-empty');
  await writeFile(file, withUser ? '[user]\n\tname = Test Person\n\temail = test@example.invalid\n' : '');
  return file;
}

/** Runs a kit CLI in a temp workspace. */
const cli = (name, args, ws, gitFile) =>
  run(process.execPath, [script(name), ...args], { env: { ...process.env, LSK_WORKSPACE: ws, GIT_CONFIG_GLOBAL: gitFile } });

const commitSubjects = async (dir, gitFile) =>
  (await run('git', ['log', '--format=%s'], { cwd: dir, env: { ...process.env, GIT_CONFIG_GLOBAL: gitFile } })).stdout.trim().split('\n');

async function assertRejects(promise, re) {
  try {
    await promise;
  } catch (err) {
    match(err.message, re);
    return;
  }
  throw new Error('expected a rejection');
}

test('siteDir joins the sites folder and checks the slug', () => {
  equal(siteDir('bobs-lawn', join('x', 'sites')), join('x', 'sites', 'bobs-lawn'));
  throws(() => siteDir('Bad Name', 'x'), /Bad name/);
  throws(() => siteDir('../evil', 'x'), /Bad name/);
});

test('copyTemplate skips node_modules, dist, .astro and shots, and refuses an existing folder', () =>
  withTemp(async (tmp) => {
    const src = join(tmp, 'tpl');
    await mkdir(join(src, 'src'), { recursive: true });
    for (const skipped of ['node_modules', 'dist', '.astro', 'shots']) {
      await mkdir(join(src, skipped), { recursive: true });
      await writeFile(join(src, skipped, 'x.txt'), 'x');
    }
    await writeFile(join(src, 'site.json'), '{}');
    await writeFile(join(src, 'src', 'a.txt'), 'a');
    const dest = join(tmp, 'sites', 'one');
    await copyTemplate(src, dest);
    ok(existsSync(join(dest, 'site.json')));
    ok(existsSync(join(dest, 'src', 'a.txt')));
    for (const skipped of ['node_modules', 'dist', '.astro', 'shots']) equal(existsSync(join(dest, skipped)), false, skipped);
    await assertRejects(copyTemplate(src, dest), /already exists/);
  }));

test('copyTemplate on the real template keeps site.json and .gitignore and leaves out node_modules', () =>
  withTemp(async (tmp) => {
    const dest = join(tmp, 'site');
    await copyTemplate(TEMPLATE, dest);
    ok(existsSync(join(dest, 'site.json')));
    ok(existsSync(join(dest, 'package.json')));
    ok(existsSync(join(dest, '.gitignore')));
    equal(existsSync(join(dest, 'node_modules')), false);
    equal(existsSync(join(dest, 'dist')), false);
  }));

test('prefillSiteJson with a candidate fills the facts and turns the sample off', () => {
  const out = prefillSiteJson(sample(), candidate());
  equal(out.sample, false);
  equal(out.demo, true);
  equal(out.name, 'Fake Mowing Co');
  equal(out.trade, 'lawn care');
  equal(out.phone, '(555) 555-0142');
  equal(out.town, 'Testville');
  equal(out.state, 'IN');
  equal(out.address, '1 Test St, Testville, IN 46000');
  equal(out.rating, 4.5);
  equal(out.reviewCount, 12);
  deepEqual([out.serviceArea, out.hours, out.services, out.reviews], [[], [], [], []]);
  equal(out.description, '');
  equal(out.url, '');
  equal(out.form.endpoint, '');
});

test('prefillSiteJson with no candidate blanks every business fact', () => {
  const input = sample();
  const out = prefillSiteJson(input, null);
  equal(out.sample, false);
  equal(out.demo, true);
  for (const k of ['name', 'trade', 'phone', 'town', 'state', 'address', 'description', 'url']) equal(out[k], '', k);
  for (const k of ['serviceArea', 'hours', 'services', 'reviews']) deepEqual(out[k], [], k);
  equal(out.rating, null);
  equal(out.reviewCount, null);
  equal(input.name, 'Sample Lawn Care', 'the input is not changed');
});

test('prefillSiteJson turns an empty or non-numeric rating and review count into null', () => {
  for (const bad of ['', 'n/a', undefined]) {
    const out = prefillSiteJson(sample(), candidate({ rating: bad, reviews: bad }));
    equal(out.rating, null, String(bad));
    equal(out.reviewCount, null, String(bad));
  }
});

test('photoExtension keeps only jpeg, png and webp, in lowercase', () => {
  equal(photoExtension('image/jpeg'), 'jpg');
  equal(photoExtension('IMAGE/PNG; charset=binary'), 'png');
  equal(photoExtension(' image/webp '), 'webp');
  for (const bad of ['text/html', 'image/gif', 'image/svg+xml', '', null, undefined]) equal(photoExtension(bad), null, String(bad));
});

test('nextPhotoNumber is one past the highest photo number', () => {
  equal(nextPhotoNumber([]), 1);
  equal(nextPhotoNumber(['photo-1.png', 'photo-3.jpg', 'photos.json', 'other.png']), 4);
  equal(nextPhotoNumber(['photo-9.webp', 'photo-10.png']), 11);
});

test('shotStamp is the local date and time as YYYYMMDD-HHmm', () => {
  equal(shotStamp(new Date(2026, 0, 5, 7, 3)), '20260105-0703');
  equal(shotStamp(new Date(2026, 11, 31, 23, 59)), '20261231-2359');
});

test('new-site makes a git repo with a first commit, and a second run refuses', () =>
  withTemp(async (tmp) => {
    const git = await gitConfig(tmp, true);
    const r = await cli('new-site.mjs', ['demo-one', '--no-install'], tmp, git);
    equal(r.code, 0, r.stderr);
    match(r.stdout, /✓ Site folder ready: workspace\/sites\/demo-one/);
    const dir = join(tmp, 'sites', 'demo-one');
    ok(existsSync(join(dir, '.git')));
    equal(existsSync(join(dir, 'node_modules')), false);
    const site = JSON.parse(await readFile(join(dir, 'site.json'), 'utf8'));
    equal(site.sample, false);
    equal(site.demo, true);
    equal(site.name, '');
    deepEqual(await commitSubjects(dir, git), ['Start demo-one site from local-site-kit']);

    const again = await cli('new-site.mjs', ['demo-one', '--no-install'], tmp, git);
    equal(again.code, 1);
    equal(again.stderr, '✖ A site called "demo-one" already exists.\n→ To change it, run /build-site again with what to change.\n');
  }));

test('new-site takes away a half-made folder when the template copy stops partway', () =>
  withTemp(async (tmp) => {
    const dir = join(tmp, 'sites', 'demo-half');
    // A copy that has made the folder and one file, then fails (a full disk, a file another program has open).
    const copy = async (_from, to) => {
      await mkdir(to, { recursive: true });
      await writeFile(join(to, 'package.json'), '{}');
      throw new Error('copy stopped');
    };
    await assertRejects(makeSiteFolder({ dir, slug: 'demo-half', candidate: null, install: false, copy }), /copy stopped/);
    equal(existsSync(dir), false, 'the half-made folder is gone, so a second run does not say it already exists');
  }));

test('makeSiteFolder never deletes a folder that was already there', () =>
  withTemp(async (tmp) => {
    const dir = join(tmp, 'sites', 'demo-kept');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'FACTS.md'), 'notes\n');
    await assertRejects(makeSiteFolder({ dir, slug: 'demo-kept', candidate: null, install: false }), /already exists/);
    equal(readFileSync(join(dir, 'FACTS.md'), 'utf8'), 'notes\n');
  }));

test('new-site with a bad name says so and makes nothing', () =>
  withTemp(async (tmp) => {
    const git = await gitConfig(tmp, true);
    const r = await cli('new-site.mjs', ['Bad Name', '--no-install'], tmp, git);
    equal(r.code, 1);
    match(r.stderr, /^✖ Bad name "Bad Name"/);
    match(r.stderr, /\n→ /);
    equal(existsSync(join(tmp, 'sites')), false);
  }));

test('new-site without a git identity stops before making anything', () =>
  withTemp(async (tmp) => {
    const git = await gitConfig(tmp, false);
    const r = await cli('new-site.mjs', ['demo-two', '--no-install'], tmp, git);
    equal(r.code, 1);
    equal(r.stderr, "✖ Git doesn't know who you are yet.\n→ Run /setup again; it sets this up.\n");
    equal(existsSync(join(tmp, 'sites', 'demo-two')), false);
  }));

test('new-site --lead fills the site from that business, and says so when there is no such business', () =>
  withTemp(async (tmp) => {
    const git = await gitConfig(tmp, true);
    await makeRun(join(tmp, 'leads'), '2026-12-01-testville', {
      candidates: [cand('5555550142', { name: 'Fake Mowing Co', reviews: '12', rating: '4.500000' })],
    });
    const r = await cli('new-site.mjs', ['demo-lead', '--lead', '5555550142', '--no-install'], tmp, git);
    equal(r.code, 0, r.stderr);
    const dir = join(tmp, 'sites', 'demo-lead');
    const site = JSON.parse(await readFile(join(dir, 'site.json'), 'utf8'));
    equal(site.name, 'Fake Mowing Co');
    equal(site.phone, '(555) 555-0142');
    equal(site.rating, 4.5);
    equal(site.reviewCount, 12);
    deepEqual(await commitSubjects(dir, git), ['Start Fake Mowing Co site from local-site-kit']);

    const none = await cli('new-site.mjs', ['demo-none', '--lead', '5555550999', '--no-install'], tmp, git);
    equal(none.code, 1);
    match(none.stderr, /^✖ No business has the id 5555550999\./);
    equal(existsSync(join(tmp, 'sites', 'demo-none')), false);
  }));

test('check-site, screenshot, save-site and get-photos say so when the site does not exist', () =>
  withTemp(async (tmp) => {
    const git = await gitConfig(tmp, true);
    const cases = [
      ['check-site.mjs', ['nope']],
      ['screenshot.mjs', ['nope']],
      ['save-site.mjs', ['nope', 'msg']],
      ['get-photos.mjs', ['nope', 'http://127.0.0.1:1/x.png']],
    ];
    for (const [name, args] of cases) {
      const r = await cli(name, args, tmp, git);
      equal(r.code, 1, name);
      match(r.stderr, /^✖ There is no site called "nope"\.\n→ /, name);
    }
  }));

test('get-photos saves a photo as photo-<n>.<ext> and skips a page that is not a photo', () =>
  withTemp(async (tmp) => {
    const git = await gitConfig(tmp, true);
    const made = await cli('new-site.mjs', ['demo-photos', '--no-install'], tmp, git);
    equal(made.code, 0, made.stderr);
    const www = join(tmp, 'www');
    await mkdir(www);
    await cp(PIXEL, join(www, 'pixel.png'));
    await writeFile(join(www, 'page.html'), '<p>hi</p>');
    const server = await serveDir(www);
    try {
      const r = await cli('get-photos.mjs', ['demo-photos', `${server.url}/pixel.png`, `${server.url}/page.html`], tmp, git);
      equal(r.code, 0, r.stderr);
      match(r.stdout + r.stderr, /not a photo/);
      const photos = join(tmp, 'sites', 'demo-photos', 'src', 'assets', 'photos');
      ok(existsSync(join(photos, 'photo-1.png')));
      equal(existsSync(join(photos, 'photo-2.png')), false);
      deepEqual(JSON.parse(readFileSync(join(photos, 'photos.json'), 'utf8')), { 'photo-1.png': { alt: '', source: `${server.url}/pixel.png` } });
      ok(readFileSync(join(photos, 'photo-1.png')).equals(readFileSync(PIXEL)));

      const second = await cli('get-photos.mjs', ['demo-photos', `${server.url}/pixel.png`], tmp, git);
      equal(second.code, 0, second.stderr);
      ok(existsSync(join(photos, 'photo-2.png')));
      deepEqual(Object.keys(JSON.parse(readFileSync(join(photos, 'photos.json'), 'utf8'))), ['photo-1.png', 'photo-2.png']);

      const none = await cli('get-photos.mjs', ['demo-photos', `${server.url}/page.html`], tmp, git);
      equal(none.code, 1);
      match(none.stderr, /not a photo/);
      match(none.stderr, /\n→ /);
    } finally {
      await server.close();
    }
  }));

test('save-site commits the changes, does nothing when clean, and --push without an origin says so', () =>
  withTemp(async (tmp) => {
    const git = await gitConfig(tmp, true);
    const made = await cli('new-site.mjs', ['demo-save', '--no-install'], tmp, git);
    equal(made.code, 0, made.stderr);
    const dir = join(tmp, 'sites', 'demo-save');

    const clean = await cli('save-site.mjs', ['demo-save', 'Nothing changed'], tmp, git);
    equal(clean.code, 0, clean.stderr);
    match(clean.stdout, /^✓ Nothing new to save/);
    equal((await commitSubjects(dir, git)).length, 1);

    writeFileSync(join(dir, 'notes.txt'), 'hello');
    const saved = await cli('save-site.mjs', ['demo-save', 'Add a notes file', '--push'], tmp, git);
    equal(saved.code, 0, saved.stderr);
    match(saved.stdout, /✓ Saved: Add a notes file/);
    match(saved.stdout, /nothing was sent/i);
    deepEqual(await commitSubjects(dir, git), ['Add a notes file', 'Start demo-save site from local-site-kit']);
  }));

test('get-photos checks the 10 MB limit on the bytes it receives, even with no Content-Length', () =>
  withTemp(async (tmp) => {
    const git = await gitConfig(tmp, true);
    const made = await cli('new-site.mjs', ['demo-big', '--no-install'], tmp, git);
    equal(made.code, 0, made.stderr);
    const server = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'image/png' }); // no Content-Length: sent in chunks
      const chunk = Buffer.alloc(1024 * 1024);
      for (let i = 0; i < 11; i++) res.write(chunk);
      res.end();
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    try {
      const r = await cli('get-photos.mjs', ['demo-big', `http://127.0.0.1:${server.address().port}/big.png`], tmp, git);
      equal(r.code, 1);
      match(r.stderr, /bigger than 10 MB/);
      equal(existsSync(join(tmp, 'sites', 'demo-big', 'src', 'assets', 'photos', 'photo-1.png')), false);
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  }));
