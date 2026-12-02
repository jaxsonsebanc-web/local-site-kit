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

/**
 * A photo's width and height in pixels, read from the start of its bytes (png, jpeg or webp), or null when they
 * can't be read there.
 */
export function photoSize(bytes) {
  const b = Buffer.from(bytes);
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') {
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xd8) return jpegSize(b);
  if (b.length >= 16 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8 ' && b.length >= 30 && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    }
    if (kind === 'VP8L' && b.length >= 25 && b[20] === 0x2f) {
      const bits = b.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X' && b.length >= 30) return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
  }
  return null;
}

/** Walks a jpeg's segments to its frame header (SOF0-SOF15, but not DHT, JPG or DAC), which holds the size. */
function jpegSize(b) {
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) {
      i++; // fill byte
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2; // markers with no length
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end of image, or the picture data, before any size
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return i + 9 <= b.length ? { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) } : null;
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
