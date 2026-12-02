import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CONFIG_PATH } from './paths.mjs';

const MAX_NEARBY = 8;
const GITHUB_USER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

function titleCase(s) {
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
    throw new Error('Your saved settings file is damaged and cannot be read.');
  }
}

export function writeConfig(cfg, path = CONFIG_PATH) {
  const ordered = {
    homeTown: cfg.homeTown,
    state: cfg.state,
    nearbyTowns: cfg.nearbyTowns ?? [],
    partnerGithub: cfg.partnerGithub ?? '',
  };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(ordered, null, 2) + '\n', 'utf8');
}

/** Returns a list of plain-words problems; an empty list means the config is good. */
export function validateConfig(cfg) {
  const problems = [];
  if (!cfg || typeof cfg !== 'object') return ['settings are missing'];
  if (typeof cfg.homeTown !== 'string' || !cfg.homeTown.trim()) problems.push('homeTown is missing');
  if (typeof cfg.state !== 'string' || !/^[A-Z]{2}$/.test(cfg.state)) {
    problems.push('state must be a two-letter code like IN');
  }
  const nearby = cfg.nearbyTowns ?? [];
  if (!Array.isArray(nearby)) {
    problems.push('nearbyTowns must be a list of towns');
  } else {
    if (nearby.length > MAX_NEARBY) problems.push(`nearbyTowns can hold at most ${MAX_NEARBY} towns`);
    nearby.forEach((t, i) => {
      if (!t || typeof t.town !== 'string' || !t.town.trim() || typeof t.state !== 'string' || !/^[A-Z]{2}$/.test(t.state)) {
        problems.push(`nearby town ${i + 1} needs a town name and a two-letter state like IN`);
      }
    });
  }
  // An empty partnerGithub means "not set yet"; a value must look like a GitHub username.
  const partner = cfg.partnerGithub ?? '';
  if (typeof partner !== 'string' || (partner !== '' && !GITHUB_USER_RE.test(partner))) {
    problems.push('partnerGithub must be a GitHub username (letters, numbers and dashes)');
  }
  return problems;
}
