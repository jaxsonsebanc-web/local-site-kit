// Pure helpers for the site scripts: where a site lives, copying the template, filling site.json, photo and screenshot names.
import { existsSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { normalizePhone, formatPhone } from './phone.mjs';
import { ROOT, SITES_DIR } from './paths.mjs';
import { fail } from './run.mjs';
import { assertSlug } from './slug.mjs';

export const TEMPLATE_DIR = join(ROOT, 'template');

// Folders the template builds or installs; a new site starts without them.
const SKIPPED = new Set(['node_modules', 'dist', '.astro', 'shots']);

/** workspace/sites/<slug>. Throws on a bad slug. */
export function siteDir(slug, sitesDir = SITES_DIR) {
  return join(sitesDir, assertSlug(slug));
}

/** Checks a slug typed by the user; ends the CLI with a plain message when it is bad. */
export function slugOrFail(slug) {
  try {
    return assertSlug(slug);
  } catch (err) {
    return fail(err.message, 'Run it again with a name like bobs-lawn-care.');
  }
}

/** The folder of a site that exists, or ends the CLI saying there is none. */
export function requireSite(slug) {
  const dir = siteDir(slugOrFail(slug));
  if (!existsSync(join(dir, 'site.json'))) {
    return fail(`There is no site called "${slug}".`, 'Run /build-site to make it first.');
  }
  return dir;
}

/** Copies the template to dest, leaving out node_modules, dist, .astro and shots. Throws when dest exists. */
export async function copyTemplate(templateDir, dest) {
  if (existsSync(dest)) throw new Error(`${dest} already exists`);
  await cp(templateDir, dest, {
    recursive: true,
    errorOnExist: true,
    filter: (src) => !relative(templateDir, src).split(sep).some((part) => SKIPPED.has(part)),
  });
}

function toNumber(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * A new site.json from the template's sample: every business fact is cleared, then filled from the
 * candidate when there is one. Always a demo, never the sample. The input is not changed.
 */
export function prefillSiteJson(site, candidate) {
  const out = {
    ...site,
    sample: false,
    demo: true,
    name: '',
    trade: '',
    phone: '',
    town: '',
    state: '',
    address: '',
    serviceArea: [],
    hours: [],
    rating: null,
    reviewCount: null,
    services: [],
    reviews: [],
    description: '',
    url: '',
    form: { ...site.form, endpoint: '' },
  };
  if (candidate) {
    const phone = normalizePhone(candidate.id);
    Object.assign(out, {
      name: candidate.name ?? '',
      trade: candidate.trade ?? '',
      phone: phone ? formatPhone(phone) : '',
      town: candidate.town ?? '',
      state: candidate.state ?? '',
      address: candidate.address ?? '',
      rating: toNumber(candidate.rating),
      reviewCount: toNumber(candidate.reviews),
    });
  }
  return out;
}

const PHOTO_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** The lowercase file extension for a photo's content type, or null when it is not a jpeg, png or webp. */
export function photoExtension(contentType) {
  const type = String(contentType ?? '').split(';')[0].trim().toLowerCase();
  return PHOTO_TYPES[type] ?? null;
}

/** The next free photo number, one past the highest photo-<n> in the names. */
export function nextPhotoNumber(names) {
  let highest = 0;
  for (const name of names) {
    const m = /^photo-(\d+)\./.exec(name);
    if (m) highest = Math.max(highest, Number(m[1]));
  }
  return highest + 1;
}

/** The local date and time as YYYYMMDD-HHmm, for screenshot names. Never uses UTC. */
export function shotStamp(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;
}
