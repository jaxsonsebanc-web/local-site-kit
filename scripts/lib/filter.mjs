import { isTollFree, formatPhone, normalizePhone } from './phone.mjs';
import { slugify } from './slug.mjs';
import { parseInputId } from './queries.mjs';

const STATES = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT',
  delaware: 'DE', 'district of columbia': 'DC', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID',
  illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME',
  maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM',
  'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR',
  pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN',
  texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV',
  wisconsin: 'WI', wyoming: 'WY',
};
const STATE_CODES = new Set(Object.values(STATES));
const ADDRESS_STATE = /,\s*([A-Z]{2})\s+\d{5}(-\d{4})?\s*$/;
const NAME_SUFFIX = new Set(['llc', 'inc', 'co', 'corp', 'company', 'ltd']);

export const DROP_REASONS = ['closed', 'no_phone', 'toll_free', 'out_of_state', 'chain', 'has_site', 'skip_list', 'seen', 'duplicate'];

/** Where a listing's website points: none, only a social/directory page, or a site of its own. */
export function classifyWebsite(url, hosts) {
  const text = String(url ?? '').trim().toLowerCase();
  if (!text) return 'no_site';
  const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^/?#@]*@)?([^/?#:]*)/.exec(text);
  const host = (m?.[1] ?? '').replace(/^www\./, '').replace(/\.$/, '');
  if (!host) return 'has_site';
  for (const h of hosts) {
    if (host === h || host.endsWith(`.${h}`)) return 'social_only';
  }
  return 'has_site';
}

function completeAddress(row) {
  try {
    const parsed = JSON.parse(row.complete_address || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** Two-letter state of a listing: from the end of its address, else from complete_address. Null when unknown. */
export function stateOf(row) {
  const m = ADDRESS_STATE.exec(String(row.address ?? ''));
  if (m && STATE_CODES.has(m[1])) return m[1];
  const state = String(completeAddress(row).state ?? '').trim();
  if (/^[A-Za-z]{2}$/.test(state) && STATE_CODES.has(state.toUpperCase())) return state.toUpperCase();
  return STATES[state.toLowerCase()] ?? null;
}

/** The town a listing is in: complete_address.city, else the address's second-to-last part, else the fallback. */
export function townOf(row, fallback) {
  const city = String(completeAddress(row).city ?? '').trim();
  if (city) return city;
  const parts = String(row.address ?? '').split(',').map((p) => p.trim());
  if (parts.length >= 2 && parts.at(-2)) return parts.at(-2);
  return fallback;
}

function words(name) {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** A name for telling two listings apart: no "the" in front, no LLC/Inc/Co at the end. */
export function normalizeName(name) {
  const w = words(name);
  if (w.length > 1 && w[0] === 'the') w.shift();
  while (w.length > 1 && NAME_SUFFIX.has(w.at(-1))) w.pop();
  return w.join(' ');
}

/** Like normalizeName but keeps every word, for matching against the chain list. */
export function chainKey(name) {
  return words(name).join(' ');
}

export function isChain(name, chains) {
  const key = ` ${chainKey(name)} `;
  return chains.some((c) => {
    const ck = chainKey(c);
    return ck !== '' && key.includes(` ${ck} `);
  });
}

export function nameTownKey(name, town) {
  return `${normalizeName(name)}|${slugify(town)}`;
}

/**
 * Keeps listings with no website of their own (or only a social page) and a usable, local phone number.
 * ctx: {places: Map<townSlug,{town,state}>, tradeLabels: Map<tradeSlug,label>, hosts, chains,
 *       seen: {phone10: {run}}, skip: {phones: Set, nameTown: Set}, runId}
 */
export function filterLeads(rows, ctx) {
  const dropped = Object.fromEntries(DROP_REASONS.map((r) => [r, 0]));
  const kept = [];

  for (const row of rows) {
    const ids = parseInputId(row.input_id);
    const place = ids ? ctx.places.get(ids.townSlug) : undefined;
    const name = String(row.title ?? '').trim();
    const town = townOf(row, place?.town ?? '');
    const phone10 = normalizePhone(row.phone);
    const kind = classifyWebsite(row.website, ctx.hosts);

    let reason = null;
    if (/closed/i.test(row.status ?? '')) reason = 'closed';
    else if (!phone10) reason = 'no_phone';
    else if (isTollFree(phone10)) reason = 'toll_free';
    else if (place?.state && stateOf(row) && stateOf(row) !== place.state) reason = 'out_of_state';
    else if (isChain(name, ctx.chains)) reason = 'chain';
    else if (kind === 'has_site') reason = 'has_site';
    else if (ctx.skip.phones.has(phone10) || ctx.skip.nameTown.has(nameTownKey(name, town))) reason = 'skip_list';
    else if (ctx.seen?.[phone10] && ctx.seen[phone10].run !== ctx.runId) reason = 'seen';

    if (reason) {
      dropped[reason]++;
      continue;
    }
    kept.push({
      id: phone10,
      name,
      category: row.category ?? '',
      phone: formatPhone(phone10),
      town,
      state: stateOf(row) ?? place?.state ?? '',
      address: row.address ?? '',
      rating: row.review_rating ?? '',
      reviews: row.review_count ?? '',
      website: row.website ?? '',
      kind,
      mapsLink: row.link ?? '',
      cid: row.cid ?? '',
      trade: (ids && ctx.tradeLabels.get(ids.tradeSlug)) || row.category || '',
    });
  }

  // The listing with the most reviews is the real one when a business shows up twice.
  const reviews = (c) => Number(c.reviews) || 0;
  kept.sort((a, b) => reviews(b) - reviews(a)); // Array.sort is stable
  const phones = new Set();
  const names = new Set();
  const candidates = [];
  for (const c of kept) {
    const key = nameTownKey(c.name, c.town);
    // A name with no letters or digits in it (all symbols) says nothing about who it is.
    const nameful = normalizeName(c.name) !== '';
    const duplicate = phones.has(c.id) || (nameful && names.has(key));
    // Both keys are marked even for a dropped listing: it is the same business, so a later listing that shares
    // only its other key (its phone, or its name) is that business again and must not become a second call.
    phones.add(c.id);
    if (nameful) names.add(key);
    if (duplicate) {
      dropped.duplicate++;
      continue;
    }
    candidates.push(c);
  }

  return { candidates, report: { total: rows.length, kept: candidates.length, dropped } };
}
