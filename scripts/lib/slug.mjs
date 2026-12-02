const MAX_SLUGIFY = 40;
const MAX_SLUG = 58; // Cloudflare Pages project-name limit
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function slugify(s) {
  const full = String(s)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replaceAll('&', ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (full.length <= MAX_SLUGIFY) return full;
  const head = full.slice(0, MAX_SLUGIFY);
  // Cut at a dash so a word is never chopped in half (unless it is one long word).
  if (full[MAX_SLUGIFY] === '-') return head;
  const cut = head.lastIndexOf('-');
  return cut > 0 ? head.slice(0, cut) : head;
}

export function assertSlug(s) {
  if (typeof s !== 'string' || s.length > MAX_SLUG || !SLUG_RE.test(s)) {
    throw new Error(`Bad name "${s}": use lowercase letters, numbers and dashes only.`);
  }
  return s;
}
