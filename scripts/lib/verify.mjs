// The live check: is the deployed page really there, really this build, and noindexed.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body) => {
    if (body[0] === '#') {
      const code = body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : Number(body.slice(1));
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

// Headers can be a Headers object or a plain object with lowercase names.
function header(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) ?? '';
  return headers[name] ?? headers[name.toLowerCase()] ?? '';
}

/** The problems with one live response, as plain sentences. An empty list means it passed. */
export function checkLiveResponse({ status, headers, body }, site) {
  const failures = [];
  if (status !== 200) failures.push(`The page answered with status ${status}, not 200.`);
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body ?? '');
  const titleText = title ? decodeEntities(title[1]) : '';
  if (site.name && !titleText.toLowerCase().includes(site.name.toLowerCase())) {
    failures.push(`The page title does not contain "${site.name}".`);
  }
  // A leading country code 1 is dropped, as the template's own check does.
  const all = String(site.phone ?? '').replace(/\D/g, '');
  const digits = all.length === 11 && all.startsWith('1') ? all.slice(1) : all;
  if (digits && !String(body ?? '').includes(`tel:+1${digits}`) && !String(body ?? '').replace(/\D/g, '').includes(digits)) {
    failures.push(`The phone number ${site.phone} is not on the page.`);
  }
  if (site.demo && !/noindex/i.test(header(headers, 'x-robots-tag'))) failures.push('noindex header missing');
  return failures;
}

// Plain words for a failed request; the raw error code stays out of what the friend sees.
function unreachable(err, timeoutMs) {
  const code = err.cause?.code ?? err.code;
  if (err.name === 'TimeoutError' || err.name === 'AbortError') return `Couldn't reach the site (no answer within ${Math.round(timeoutMs / 1000)} seconds).`;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return "Couldn't reach the site (the address isn't working yet).";
  return "Couldn't reach the site.";
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fetches the live page until it passes checkLiveResponse and /lsk-build.txt equals buildId, up to `tries` times.
 * A request that fails (DNS, TLS, timeout) counts as a failed attempt. Never throws, and never exits the process.
 * Returns {ok, failures, attempts}; failures are those of the last attempt.
 * onWait, if given, is called once, after the first failed attempt and before the first retry.
 */
export async function verifyLive(url, site, { buildId, tries = 12, delayMs = 5000, timeoutMs = 15000, fetchImpl = fetch, onWait } = {}) {
  const base = url.replace(/\/+$/, '');
  const get = async (target) => fetchImpl(target, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  let failures = [];
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const page = await get(base + '/');
      failures = checkLiveResponse({ status: page.status, headers: page.headers, body: await page.text() }, site);
      if (failures.length === 0) {
        const build = await get(`${base}/lsk-build.txt`);
        let live = '';
        if (build.status === 200) live = (await build.text()).trim();
        else await build.body?.cancel();
        if (live !== String(buildId).trim()) failures = ['The live site is still showing an older version'];
      }
    } catch (err) {
      failures = [unreachable(err, timeoutMs)];
    }
    if (failures.length === 0) return { ok: true, failures: [], attempts: attempt };
    if (attempt === 1 && tries > 1) onWait?.();
    if (attempt < tries && delayMs > 0) await sleep(delayMs);
  }
  return { ok: false, failures, attempts: tries };
}
