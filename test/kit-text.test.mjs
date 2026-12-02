// The agent-facing text: .claude/settings.json, CLAUDE.md and the five skills.
// These are what the friend's Claude reads, so the tests hold them to the kit's rules:
// a narrow allow list, commands that match it, scripts that exist, and nothing personal.
import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const SKILLS = ['setup', 'find-leads', 'build-site', 'handoff', 'update'];

/** Tracked files plus new, unignored ones, so a file is checked before its first commit. Never workspace/. */
function kitFiles() {
  const r = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' });
  equal(r.status, 0, `git ls-files failed: ${r.stderr}`);
  return r.stdout.split('\n').filter(Boolean).filter((f) => existsSync(join(ROOT, f)));
}

/** A file's text, or null for a binary file (a NUL byte in the first 8 KB). */
function textOf(file) {
  const buf = readFileSync(join(ROOT, file));
  if (buf.subarray(0, 8192).includes(0)) return null;
  return buf.toString('utf8');
}

function settings() {
  return JSON.parse(readFileSync(join(ROOT, '.claude', 'settings.json'), 'utf8'));
}

/** The agent-facing text files: CLAUDE.md, the kit's skills, README, SETUP and docs (those last three from Task 11). */
function agentTextFiles() {
  return kitFiles().filter(
    (f) => f === 'CLAUDE.md' || f === 'README.md' || f === 'SETUP.md' || /^docs\/[^/]+\.md$/.test(f) || /^\.claude\/skills\/.+\.md$/.test(f),
  );
}

const INNER = [
  'npm install *', 'npm run *', 'node scripts/*', 'node --version',
  'npx wrangler *', 'npx astro *', 'npx playwright *',
  'git status *', 'git add *', 'git commit *', 'git pull *', 'git push *', 'git init *', 'git clone *', 'git log *',
  'git diff *', 'git --version',
  'gh --version', 'gh repo create *', 'gh repo view *', 'gh auth status *', 'gh auth login *', 'gh auth setup-git *',
  'gh api user *', 'gh api -X PUT repos/*/collaborators/*',
  '.claude/skills/impeccable/scripts/impeccable *',
];

test('settings.json starts in acceptEdits and never bypasses permissions', () => {
  const s = settings();
  equal(s.$schema, 'https://json.schemastore.org/claude-code-settings.json');
  equal(s.permissions.defaultMode, 'acceptEdits');
  const text = readFileSync(join(ROOT, '.claude', 'settings.json'), 'utf8');
  ok(!text.includes('bypassPermissions'), 'settings.json must never mention bypassPermissions');
});

test('settings.json allows exactly the kit commands, in both shells', () => {
  const allow = settings().permissions.allow;
  const expected = ['WebSearch', 'WebFetch', ...INNER.map((x) => `Bash(${x})`), ...INNER.map((x) => `PowerShell(${x})`)];
  deepEqual([...allow].sort(), [...expected].sort());
  equal(new Set(allow).size, allow.length, 'no rule is listed twice');
  for (const banned of ['Bash(*)', 'Bash(git *)', 'PowerShell(*)', 'PowerShell(git *)', 'Bash(gh repo *)', 'Bash(gh api *)']) {
    ok(!allow.includes(banned), `${banned} must not be allowed`);
  }
});

test('every Bash rule has its PowerShell twin and the other way round', () => {
  const allow = settings().permissions.allow;
  const inner = (shell) => allow.filter((r) => r.startsWith(`${shell}(`)).map((r) => r.slice(shell.length + 1, -1)).sort();
  deepEqual(inner('Bash'), inner('PowerShell'));
});

test('the kit ships exactly the five skills, each named after its folder', () => {
  const listed = new Set(
    kitFiles()
      .map((f) => /^\.claude\/skills\/([^/]+)\/SKILL\.md$/.exec(f)?.[1])
      .filter(Boolean),
  );
  deepEqual([...listed].sort(), [...SKILLS].sort());
  for (const name of SKILLS) {
    const text = readFileSync(join(ROOT, '.claude', 'skills', name, 'SKILL.md'), 'utf8');
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
    ok(front, `${name}/SKILL.md needs frontmatter`);
    equal(/^name:\s*(.+)$/m.exec(front)?.[1].trim(), name);
    ok(/^description:\s*\S/m.test(front), `${name}/SKILL.md needs a description`);
  }
});

test('every node scripts/<file>.mjs named in the agent text exists', () => {
  const files = agentTextFiles();
  ok(files.includes('CLAUDE.md'), 'CLAUDE.md is missing');
  for (const file of files) {
    for (const [, name] of textOf(file).matchAll(/node scripts\/([\w.-]+)\.mjs/g)) {
      ok(existsSync(join(ROOT, 'scripts', `${name}.mjs`)), `${file} names scripts/${name}.mjs, which does not exist`);
    }
  }
});

/** True when a command matches a Claude Code allow rule: `*` is any text, and a trailing ` *` also matches the bare command. */
function matchesRule(command, rule) {
  const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  let body = rule;
  let tail = '';
  if (body.endsWith(' *')) {
    body = body.slice(0, -2);
    tail = '( .*)?';
  }
  return new RegExp(`^${body.split('*').map(esc).join('.*')}${tail}$`).test(command);
}

const COMMAND_START = /^(node|npm|npx|git|gh|\.claude\/skills\/impeccable\/scripts\/impeccable)\s/;

test('every command the kit text tells Claude to run matches an allow rule as written', () => {
  const rules = settings().permissions.allow.filter((r) => r.startsWith('Bash(')).map((r) => r.slice(5, -1));
  const files = kitFiles().filter((f) => f === 'CLAUDE.md' || /^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(f));
  let seen = 0;
  for (const file of files) {
    for (const [, span] of textOf(file).matchAll(/`([^`\n]+)`/g)) {
      const command = span.trim();
      if (!COMMAND_START.test(command)) continue;
      seen++;
      ok(rules.some((r) => matchesRule(command, r)), `${file}: \`${command}\` matches no allow rule`);
      ok(!/&&|\|\||;|\|/.test(command.replace(/"[^"]*"/g, '""')), `${file}: \`${command}\` chains commands; use one per call`);
    }
  }
  ok(seen > 20, `expected the skills to name their commands in backticks, found ${seen}`);
});

test('no kit file names the owner, his emails or a machine path', () => {
  const banned = /\bJaxson\b|Sebanc(?!.*-web)|@gmail\.com|C:\\Users\\|\/c\/Users\//;
  for (const file of kitFiles()) {
    const text = textOf(file);
    if (text === null) continue;
    const hit = banned.exec(text);
    ok(!hit, `${file} contains "${hit?.[0]}"`);
  }
});

test('the kit text has no wikilinks', () => {
  for (const file of agentTextFiles()) {
    ok(!textOf(file).includes('[['), `${file} contains a wikilink`);
  }
});
