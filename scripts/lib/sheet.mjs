import { compareCandidates } from './leads.mjs';

export const SHEET_COLUMNS = ['Business', 'Trade', 'Phone', 'Town', 'Address', 'Rating', 'Reviews', 'What they have now', 'Maps link', 'Checked on', 'Status', 'Notes'];
export const UNSURE_COLUMNS = [...SHEET_COLUMNS, 'Why unsure'];
export const DNC_NOTICE = 'This list has not been checked against the Do-Not-Call registry. Read docs/CALLING-RULES.md before calling.';

/** 4.400000 -> 4.4; anything that is not a number is left as it is. */
function tidyRating(rating) {
  const n = Number(rating);
  return String(rating ?? '').trim() !== '' && Number.isFinite(n) ? String(n) : String(rating ?? '');
}

function whatTheyHave(c) {
  if (c.kind === 'no_site') return 'Nothing';
  return c.website || 'A social media page';
}

function sheetRow(c, check, previous) {
  const before = previous?.get(c.phone);
  return {
    Business: c.name,
    Trade: c.trade,
    Phone: c.phone,
    Town: c.town,
    Address: c.address || 'Service area (no street address)',
    Rating: tidyRating(c.rating),
    Reviews: c.reviews,
    'What they have now': whatTheyHave(c),
    'Maps link': c.mapsLink,
    'Checked on': check.checkedOn,
    Status: before?.Status ?? '',
    Notes: before?.Notes ?? '',
  };
}

/**
 * The call sheet (confirmed no website only) and the unsure list (unsure only), best leads first.
 * Has-a-website and unchecked leads go on neither. previous maps a phone to {Status, Notes} typed into an earlier sheet.
 */
export function sheetRows(candidates, checks, previous) {
  const sheet = [];
  const unsure = [];
  for (const c of [...candidates].sort(compareCandidates)) {
    const check = checks[c.id];
    if (check?.outcome === 'confirmed_no_site') sheet.push(sheetRow(c, check, previous));
    else if (check?.outcome === 'unsure') unsure.push({ ...sheetRow(c, check, previous), 'Why unsure': check.evidence });
  }
  return { sheet, unsure };
}

/** A copy of seen with every checked candidate added or refreshed, so the next search skips it. */
export function updateSeen(seen, candidates, checks, runId) {
  const next = { ...seen };
  for (const c of candidates) {
    const check = checks[c.id];
    if (check) next[c.id] = { name: c.name, run: runId, outcome: check.outcome, checkedOn: check.checkedOn };
  }
  return next;
}
