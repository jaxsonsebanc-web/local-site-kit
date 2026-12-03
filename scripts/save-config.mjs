#!/usr/bin/env node
// Usage: node scripts/save-config.mjs [--home "<Town, ST>"] [--nearby "<Town, ST>; <Town, ST>"] [--partner <github-user>]
// Merges the given values into the saved settings, checks them, and writes them.
import { parseArgs } from 'node:util';
import { CONFIG_PATH } from './lib/paths.mjs';
import { fail } from './lib/run.mjs';
import { configProblems, parseTownState, readConfig, writeConfig } from './lib/config.mjs';

const HELP = 'Run it like: node scripts/save-config.mjs --home "Delphi, IN"';
// The next step for a problem, by the setting it is about.
const NEXT_STEP = {
  home: HELP,
  nearby: 'List up to 8 nearby towns, like: node scripts/save-config.mjs --nearby "Flora, IN; Camden, IN"',
  partner: "Use your partner's GitHub name, like: node scripts/save-config.mjs --partner some-user",
};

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

  let saved;
  try {
    saved = readConfig(CONFIG_PATH);
  } catch (err) {
    // Running /setup again would hit the same damaged file, so the step is to rename it first.
    if (err.code === 'CONFIG_DAMAGED') return fail(err.message, `Rename ${CONFIG_PATH} to config-damaged.json, then run /setup again.`);
    throw err;
  }
  const cfg = { homeTown: '', state: '', nearbyTowns: [], partnerGithub: '', ...(saved ?? {}) };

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

  const problems = configProblems(cfg);
  if (problems.length > 0) {
    const what = problems.map((p) => p.message).join('; ');
    return fail(`Your settings were not saved: ${what}.`, NEXT_STEP[problems[0].setting]);
  }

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
