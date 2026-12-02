import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CONFIG_PATH } from './paths.mjs';

const MAX_NEARBY = 8;
const GITHUB_USER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

/** Title-cases a town typed all lower or all upper case; mixed case (DeMotte, McCordsville) is kept as typed. */
function titleCase(s) {
  if (s !== s.toLowerCase() && s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/(^|[\s\-'’.])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase());
}

/** "Terre Haute, IN" or "kokomo in" -> {town:'Terre Haute', state:'IN'}; anything else -> null. */
export function parseTownState(text) {
  const s = String(text ?? '').trim().replace(/\s+/g, ' ');
  const m = s.match(/^(.+?)\s*,\s*([A-Za-z]{2})$/) ?? s.match(/^(.+?)\s+([A-Za-z]{2})$/);
  if (!m) return null;
  const town = m[1].replace(/[\s,]+$/, '');
  if (!town) return null;
  return { town: titleCase(town), state: m[2].toUpperCase() };
}

/** Returns the saved config, or null if none has been saved yet. */
export function readConfig(path = CONFIG_PATH) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  try {
    return JSON.parse(text);
  } catch {
    const err = new Error('Your saved settings file is damaged and cannot be read.');
    err.code = 'CONFIG_DAMAGED';
    throw err;
  }
}

/** Writes a temp file, then swaps it in, so an interrupted save never leaves a half-written config. */
export function writeConfig(cfg, path = CONFIG_PATH) {
  const ordered = {
    homeTown: cfg.homeTown,
    state: cfg.state,
    nearbyTowns: cfg.nearbyTowns ?? [],
    partnerGithub: cfg.partnerGithub ?? '',
  };
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(ordered, null, 2) + '\n', 'utf8');
    renameSync(tmp, path);
  } catch (err) {
    // [LEARNED] — on Node 25.2.1 for Windows, fs.rmSync silently does nothing when the path has a
    // non-ASCII character (a user name like José): no error, the file stays. unlinkSync works.
    try {
      unlinkSync(tmp);
    } catch {
      // The temp file was never made, or is already gone.
    }
    throw err;
  }
}

/**
 * Like validateConfig, but each problem also names the setting it is about
 * ('home', 'nearby' or 'partner'), so a CLI can give the matching next step.
 */
export function configProblems(cfg) {
  const problems = [];
  const add = (setting, message) => problems.push({ setting, message });
  if (!cfg || typeof cfg !== 'object') {
    add('home', 'your settings are missing');
    return problems;
  }
  if (typeof cfg.homeTown !== 'string' || !cfg.homeTown.trim()) add('home', 'your home town is missing');
  if (typeof cfg.state !== 'string' || !/^[A-Z]{2}$/.test(cfg.state)) {
    add('home', 'state must be a two-letter code like IN');
  }
  const nearby = cfg.nearbyTowns ?? [];
  if (!Array.isArray(nearby)) {
    add('nearby', 'your nearby towns must be a list of towns');
  } else {
    if (nearby.length > MAX_NEARBY) add('nearby', `you can list up to ${MAX_NEARBY} nearby towns`);
    nearby.forEach((t, i) => {
      if (!t || typeof t.town !== 'string' || !t.town.trim() || typeof t.state !== 'string' || !/^[A-Z]{2}$/.test(t.state)) {
        add('nearby', `nearby town ${i + 1} needs a town name and a two-letter state like IN`);
      }
    });
  }
  // An empty partner name means "not set yet"; a value must look like a GitHub username.
  const partner = cfg.partnerGithub ?? '';
  if (typeof partner !== 'string' || (partner !== '' && !GITHUB_USER_RE.test(partner))) {
    add('partner', "your partner's GitHub name can only have letters, numbers and dashes");
  }
  return problems;
}

/** Returns a list of plain-words problems; an empty list means the config is good. */
export function validateConfig(cfg) {
  return configProblems(cfg).map((p) => p.message);
}
