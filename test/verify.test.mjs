import { test } from 'node:test';
import { equal, deepEqual, ok } from 'node:assert/strict';
import { checkLiveResponse, verifyLive } from '../scripts/lib/verify.mjs';

const site = { name: 'Joes Lawn', phone: '(555) 555-0100', demo: true };
const html = (title, extra = '') => `<html><head><title>${title}</title></head><body>${extra}</body></html>`;
const good = { status: 200, headers: { 'x-robots-tag': 'noindex' }, body: html('Joes Lawn | Delphi', '<a href="tel:+15555550100">Call</a>') };

test('checkLiveResponse passes a good page', () => {
  deepEqual(checkLiveResponse(good, site), []);
});

test('checkLiveResponse fails a 404', () => {
  const f = checkLiveResponse({ ...good, status: 404 }, site);
  equal(f.length, 1);
  ok(f[0].includes('404'));
});

test('checkLiveResponse decodes entities in the title', () => {
  const r = { ...good, body: html('Bob &amp; Sons Tree Care', '<a href="tel:+15555550100">Call</a>') };
  deepEqual(checkLiveResponse(r, { ...site, name: 'Bob & Sons' }), []);
  equal(checkLiveResponse(r, site).length, 1);
});

test('checkLiveResponse matches the name without regard to case', () => {
  deepEqual(checkLiveResponse({ ...good, body: html('JOES LAWN', 'tel:+15555550100') }, site), []);
});

test('checkLiveResponse fails a missing phone, and takes a plain-text phone', () => {
  const f = checkLiveResponse({ ...good, body: html('Joes Lawn') }, site);
  equal(f.length, 1);
  ok(/phone/i.test(f[0]));
  deepEqual(checkLiveResponse({ ...good, body: html('Joes Lawn', 'Call (555) 555-0100') }, site), []);
});

test('checkLiveResponse wants the noindex header on a demo only', () => {
  deepEqual(checkLiveResponse({ ...good, headers: {} }, site), ['noindex header missing']);
  deepEqual(checkLiveResponse({ ...good, headers: {} }, { ...site, demo: false }), []);
});

test('checkLiveResponse reads headers from a Headers object too', () => {
  deepEqual(checkLiveResponse({ ...good, headers: new Headers({ 'X-Robots-Tag': 'noindex' }) }, site), []);
});

// A fake fetch: the page answers from a list of statuses, the build file from `buildBody`.
function fakeFetch(statuses, buildBody) {
  const calls = [];
  let n = 0;
  const impl = async (url, opts) => {
    calls.push({ url, opts });
    if (url.endsWith('/lsk-build.txt')) return new Response(buildBody, { status: 200 });
    const status = statuses[Math.min(n++, statuses.length - 1)];
    return new Response(good.body, { status, headers: { 'X-Robots-Tag': 'noindex' } });
  };
  impl.calls = calls;
  return impl;
}

test('verifyLive keeps trying until the page and build id are right', async () => {
  const f = fakeFetch([404, 404, 200], 'abc-123\n');
  const r = await verifyLive('https://joes-lawn.pages.dev', site, { buildId: 'abc-123', delayMs: 0, fetchImpl: f });
  deepEqual(r, { ok: true, failures: [], attempts: 3 });
  ok(f.calls.every((c) => c.opts?.signal), 'every request has a timeout signal');
});

test('verifyLive fails when the build id never matches', async () => {
  const f = fakeFetch([200], 'old-build');
  const r = await verifyLive('https://joes-lawn.pages.dev/', site, { buildId: 'new-build', delayMs: 0, fetchImpl: f });
  equal(r.ok, false);
  equal(r.attempts, 12);
  deepEqual(r.failures, ['The live site is still showing an older version']);
  ok(f.calls.some((c) => c.url === 'https://joes-lawn.pages.dev/lsk-build.txt'));
});

test('verifyLive says it is waiting once, before the first retry', async () => {
  let waits = 0;
  const f = fakeFetch([404, 404, 200], 'b1');
  await verifyLive('https://x.pages.dev', site, { buildId: 'b1', delayMs: 0, fetchImpl: f, onWait: () => waits++ });
  equal(waits, 1);
  waits = 0;
  await verifyLive('https://x.pages.dev', site, { buildId: 'b1', delayMs: 0, fetchImpl: fakeFetch([200], 'b1'), onWait: () => waits++ });
  equal(waits, 0);
});

test('verifyLive counts a fetch error as a failed attempt', async () => {
  let n = 0;
  const impl = async (url) => {
    if (n++ === 0) throw new TypeError('fetch failed');
    if (url.endsWith('/lsk-build.txt')) return new Response('b1');
    return new Response(good.body, { status: 200, headers: { 'x-robots-tag': 'noindex' } });
  };
  const r = await verifyLive('https://x.pages.dev', site, { buildId: 'b1', delayMs: 0, fetchImpl: impl });
  deepEqual(r, { ok: true, failures: [], attempts: 2 });
  const always = async () => {
    throw new TypeError('fetch failed');
  };
  const bad = await verifyLive('https://x.pages.dev', site, { buildId: 'b1', tries: 2, delayMs: 0, fetchImpl: always });
  equal(bad.ok, false);
  equal(bad.attempts, 2);
  equal(bad.failures.length, 1);
});

test('checkLiveResponse drops a leading country code 1 from the phone, like the template does', () => {
  const plus = { ...site, phone: '+1 (555) 555-0100' };
  deepEqual(checkLiveResponse({ ...good, body: html('Joes Lawn', '<a href="tel:+15555550100">Call</a>') }, plus), []);
  const one = { ...site, phone: '1 (555) 555-0100' };
  deepEqual(checkLiveResponse({ ...good, body: html('Joes Lawn', 'Call (555) 555-0100') }, one), []);
});

test('verifyLive explains a fetch error in plain words, never a raw code', async () => {
  const run = (err) =>
    verifyLive('https://x.pages.dev', site, {
      buildId: 'b1',
      tries: 1,
      delayMs: 0,
      timeoutMs: 15000,
      fetchImpl: async () => {
        throw err;
      },
    });
  const timeout = await run(new DOMException('timed out', 'TimeoutError'));
  deepEqual(timeout.failures, ["Couldn't reach the site (no answer within 15 seconds)."]);
  const dns = await run(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }));
  deepEqual(dns.failures, ["Couldn't reach the site (the address isn't working yet)."]);
  const other = await run(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }));
  deepEqual(other.failures, ["Couldn't reach the site."]);
});

test('verifyLive cancels the build file body when it is not a 200', async () => {
  let cancelled = false;
  const impl = async (url) => {
    if (url.endsWith('/lsk-build.txt')) {
      const body = new ReadableStream({ cancel: () => (cancelled = true) });
      return { status: 404, headers: new Headers(), body, text: async () => '' };
    }
    return new Response(good.body, { status: 200, headers: { 'x-robots-tag': 'noindex' } });
  };
  const r = await verifyLive('https://x.pages.dev', site, { buildId: 'b1', tries: 1, delayMs: 0, fetchImpl: impl });
  equal(r.ok, false);
  equal(cancelled, true);
});
