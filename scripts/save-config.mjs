#!/usr/bin/env node
// Usage: node scripts/save-config.mjs [--home "<Town, ST>"] [--nearby "<Town, ST>; <Town, ST>"] [--partner <github-user>]
// Merges the given values into the saved settings, checks them, and writes them.
import { parseArgs } from 'node:util';
import { CONFIG_PATH } from './lib/paths.mjs';
import { fail } from './lib/run.mjs';
import { parseTownState, readConfig, validateConfig, writeConfig } from './lib/config.mjs';

const HELP = 'Run it like: node scripts/save-config.mjs --home "Delphi, IN"';

function main() {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({
      options: {
        home: { type: 'string' },
        nearby: { type: 'string' },
        partner: { type: 'string' },
      },
      allowPositionals: true,
    }));
  } catch (err) {
    return fail('I did not understand one of the options you gave.', HELP);
  }
  if (positionals.length > 0 || (values.home === undefined && values.nearby === undefined && values.partner === undefined)) {
    return fail('There was nothing to save.', HELP);
  }

  const cfg = { homeTown: '', state: '', nearbyTowns: [], partnerGithub: '', ...(readConfig(CONFIG_PATH) ?? {}) };

  if (values.home !== undefined) {
    const home = parseTownState(values.home);
    if (!home) return fail(`I could not read "${values.home}" as a town.`, 'Write it like "Delphi, IN".');
    cfg.homeTown = home.town;
    cfg.state = home.state;
  }
  if (values.nearby !== undefined) {
    const towns = [];
    for (const part of values.nearby.split(';').map((p) => p.trim()).filter(Boolean)) {
      const t = parseTownState(part);
      if (!t) return fail(`I could not read "${part}" as a town.`, 'Write nearby towns like "Flora, IN; Camden, IN".');
      towns.push(t);
    }
    cfg.nearbyTowns = towns;
  }
  if (values.partner !== undefined) cfg.partnerGithub = values.partner.trim();

  const problems = validateConfig(cfg);
  if (problems.length > 0) return fail(`Your settings were not saved: ${problems.join('; ')}.`, HELP);

  writeConfig(cfg, CONFIG_PATH);
  const nearby = cfg.nearbyTowns.length;
  console.log(
    `✓ Saved your settings: home town ${cfg.homeTown || '(not set)'}, ${cfg.state || '--'}; ` +
      `${nearby} nearby town${nearby === 1 ? '' : 's'}; partner ${cfg.partnerGithub || '(not set)'}.`,
  );
}

try {
  main();
} catch (err) {
  fail(err?.message ?? 'Something went wrong while saving your settings.', 'Run /setup again.');
}
