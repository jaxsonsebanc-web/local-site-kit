// The agent-facing text: .claude/settings.json, CLAUDE.md, the five skills, and the README, SETUP and docs/ he and
// his Claude read. The tests hold them to the kit's rules: a narrow allow list, commands that match it, scripts,
// docs and anchors that exist, and nothing personal.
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
  'npm ci *', 'npm run *', 'node scripts/*', 'node --version',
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

/** The text without fenced code blocks: what he pastes into his own window lives there, not in inline backticks. */
function withoutFences(text) {
  return text.replace(/^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$/gm, '');
}

test('every command the kit text tells Claude to run matches an allow rule as written', () => {
  const rules = settings().permissions.allow.filter((r) => r.startsWith('Bash(')).map((r) => r.slice(5, -1));
  // TROUBLESHOOTING.md is in: CLAUDE.md sends Claude there when something fails. SETUP.md is not: it runs before
  // the kit's allow list applies.
  const files = kitFiles().filter(
    (f) => f === 'CLAUDE.md' || f === 'docs/TROUBLESHOOTING.md' || /^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(f),
  );
  ok(files.includes('docs/TROUBLESHOOTING.md'), 'docs/TROUBLESHOOTING.md is missing');
  let seen = 0;
  for (const file of files) {
    for (const [, span] of withoutFences(textOf(file)).matchAll(/`([^`\n]+)`/g)) {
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

const DOCS = ['README.md', 'SETUP.md', 'docs/ACCOUNTS.md', 'docs/PERMISSIONS.md', 'docs/CALLING-RULES.md', 'docs/TROUBLESHOOTING.md'];

test('the human docs exist and fall under the agent-text checks', () => {
  const files = agentTextFiles();
  for (const doc of DOCS) ok(files.includes(doc), `${doc} is missing`);
});

test('no kit file tells anyone to run Claude Code\'s own /doctor (the kit\'s check-up is npm run doctor)', () => {
  // scripts/doctor.mjs and lib/doctor.mjs are file names, not the command: a slash after a word, dot or dash is a path.
  const command = /(^|[^\w./-])\/doctor\b/m;
  ok(command.test('Ask Claude to run /doctor.') && !command.test('node scripts/doctor.mjs lib/doctor.mjs'), 'the pattern bites');
  for (const file of kitFiles()) {
    if (file === 'test/kit-text.test.mjs') continue;
    const text = textOf(file);
    if (text === null) continue;
    const hit = command.exec(text);
    ok(!hit, `${file} names /doctor as a command: "${text.slice(Math.max(0, hit?.index - 30), hit?.index + 12)}"`);
  }
});

/** GitHub's anchor for a markdown heading: lowercase, punctuation dropped, spaces to dashes. */
function headingSlug(heading) {
  return heading.trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-');
}

const ANCHORS = ['map-search', 'cloudflare-login', 'github-login', 'npm-errors', 'command-not-found', 'usage-limits'];

test('every TROUBLESHOOTING.md#anchor the kit cites is a heading there, and all six exist', () => {
  const doc = textOf('docs/TROUBLESHOOTING.md');
  const slugs = new Set([...withoutFences(doc).matchAll(/^##\s+(.+)$/gm)].map(([, h]) => headingSlug(h)));
  for (const anchor of ANCHORS) ok(slugs.has(anchor), `docs/TROUBLESHOOTING.md has no "## " heading for #${anchor}`);
  let cited = 0;
  for (const file of kitFiles()) {
    if (file === 'test/kit-text.test.mjs') continue; // its own test names say "TROUBLESHOOTING.md#anchor"
    const text = textOf(file);
    if (text === null) continue;
    for (const [, anchor] of text.matchAll(/TROUBLESHOOTING\.md#([\w-]+)/g)) {
      cited++;
      ok(slugs.has(anchor), `${file} cites TROUBLESHOOTING.md#${anchor}, which is no heading there`);
    }
  }
  ok(cited >= 4, `expected the scripts and skills to cite TROUBLESHOOTING.md anchors, found ${cited}`);
});

test('every (#anchor) link in the kit text points at a heading in the same file', () => {
  const sameFile = /\]\(#([^)\s]+)\)/g;
  ok([...'[a](#b) [c](d.md#e)'.matchAll(sameFile)].length === 1, 'the pattern bites');
  let linked = 0;
  for (const file of agentTextFiles()) {
    const text = textOf(file);
    const slugs = new Set([...withoutFences(text).matchAll(/^#{1,6}\s+(.+)$/gm)].map(([, h]) => headingSlug(h)));
    for (const [, anchor] of text.matchAll(sameFile)) {
      linked++;
      ok(slugs.has(anchor), `${file} links (#${anchor}), which is no heading there`);
    }
  }
  ok(linked > 0, 'expected TROUBLESHOOTING.md to link its own sections');
});

test('every docs/<NAME>.md the kit names exists', () => {
  let named = 0;
  for (const file of kitFiles()) {
    const text = textOf(file);
    if (text === null) continue;
    for (const [, name] of text.matchAll(/\bdocs\/([\w-]+)\.md\b/g)) {
      named++;
      ok(existsSync(join(ROOT, 'docs', `${name}.md`)), `${file} names docs/${name}.md, which does not exist`);
    }
  }
  ok(named > 0, 'expected the kit to name its docs');
});

test('PERMISSIONS.md explains every allow rule in settings.json', () => {
  const doc = textOf('docs/PERMISSIONS.md');
  for (const rule of settings().permissions.allow) {
    const inner = /^\w+\((.*)\)$/.exec(rule)?.[1];
    const text = inner === undefined ? rule : inner.split('*')[0].trim();
    ok(doc.includes(text), `docs/PERMISSIONS.md does not mention "${text}" (from ${rule})`);
  }
});

test('the docs carry the exact wording the plan fixes', () => {
  const readme = textOf('README.md');
  ok(readme.includes('Windows 10 or 11'), 'README says "Windows 10 or 11" up top');
  ok(readme.indexOf('Windows 10 or 11') < readme.indexOf('## '), 'README says "Windows 10 or 11" before its first section');
  ok(readme.includes('irm https://claude.ai/install.ps1 | iex'), 'README has the Claude Code install line');
  ok(readme.includes('https://code.claude.com/docs/en/terminal-guide#windows'), 'README links the terminal guide');
  ok(
    readme.includes(
      'Set me up with the website kit at https://github.com/jaxsonsebanc-web/local-site-kit. Before you install or download anything, read its setup guide word for word by running this with your PowerShell tool: irm https://raw.githubusercontent.com/jaxsonsebanc-web/local-site-kit/main/SETUP.md — then follow that guide exactly.',
    ),
    'README has the step-4 prompt word for word',
  );
  const setup = textOf('SETUP.md');
  ok(setup.includes('This kit runs on Windows only.'), 'SETUP.md stops on other systems');
  for (const id of ['Git.Git', 'OpenJS.NodeJS.LTS', 'GitHub.cli']) {
    ok(setup.includes(`winget install --id ${id} -e --accept-source-agreements --accept-package-agreements`), `SETUP.md installs ${id}`);
  }
  ok(setup.includes('& "$env:ProgramFiles\\Git\\cmd\\git.exe"'), 'SETUP.md has the full git.exe path');
  ok(setup.includes('cd "$HOME\\local-site-kit"; claude'), 'SETUP.md has the restart line');
  ok(setup.includes('22.23.4'), 'SETUP.md names the Node version doctor checks for');
  const calling = textOf('docs/CALLING-RULES.md');
  for (const url of [
    'https://www.donotcall.gov',
    'https://www.ftc.gov/business-guidance/resources/complying-telemarketing-sales-rule',
    'https://www.ftc.gov/business-guidance/resources/qa-telemarketers-sellers-about-dnc-provisions-tsr',
  ]) {
    ok(calling.includes(url), `CALLING-RULES.md links ${url}`);
  }
  ok(calling.trimEnd().endsWith('This is not legal advice.'), 'CALLING-RULES.md ends with "This is not legal advice."');
});

test('the docs never mention age', () => {
  for (const doc of DOCS) {
    const hit = /\b(age|ages|aged|years old|birthday|birth date|date of birth|minor|minors|under 1[38]|13 or older|18 or older|parent|guardian)\b/i.exec(textOf(doc));
    ok(!hit, `${doc} mentions "${hit?.[0]}"`);
  }
});

test('/update skips every ORIG_HEAD command when the pull changed nothing', () => {
  // After "Already up to date." ORIG_HEAD is left over from an older pull, or missing, so neither the log nor the
  // diff may run: the skip has to come before the first one and cover the whole step.
  const text = textOf('.claude/skills/update/SKILL.md');
  const step3 = text.slice(text.indexOf('## 3.'));
  const firstUse = step3.indexOf('ORIG_HEAD');
  ok(firstUse !== -1, 'step 3 reads ORIG_HEAD');
  const before = step3.slice(0, firstUse);
  ok(before.includes('"Already up to date."'), 'step 3 names the up-to-date case before its first ORIG_HEAD command');
  ok(/skip this whole step/i.test(before), 'step 3 skips the whole step (log and diff) in that case');
});

test('/find-leads more filters the latest search first when it has no candidates.csv yet', () => {
  // The map search marks a run "done" before filter-leads makes its candidates.csv, and a session can end in
  // between, so `more` can land on a search nobody filtered.
  const text = textOf('.claude/skills/find-leads/SKILL.md');
  const more = /^- \*\*`more`\*\*:[\s\S]*?(?=^- \*\*)/m.exec(text)?.[0];
  ok(more, 'the skill has a `more` bullet');
  ok(more.includes('candidates.csv'), 'the `more` bullet checks the search for candidates.csv');
  ok(/step 3[\s\S]*step 4/.test(more), 'the `more` bullet does step 3 (the filter) before step 4 when it is missing');
});

test('every restart closes the PowerShell window and opens a new one before starting Claude again', () => {
  // Windows gives a newly installed tool's PATH only to windows opened after the install: `claude` started again
  // from the old window still has the old PATH, so node, npm and gh stay missing.
  const restartLine = 'cd "$HOME\\local-site-kit"; claude';
  let restarts = 0;
  for (const file of agentTextFiles()) {
    const text = textOf(file);
    ok(!/stays open/i.test(text), `${file} says the PowerShell window stays open`);
    for (const { index } of text.matchAll(/\/exit\b/g)) {
      const end = text.indexOf(restartLine, index);
      ok(end !== -1, `${file}: a \`/exit\` restart has no \`${restartLine}\` after it`);
      const steps = text.slice(index, end);
      // \s+ between words: the wording may wrap onto the next line.
      ok(/close\s+the\s+PowerShell\s+window/i.test(steps), `${file}: a \`/exit\` restart does not close the PowerShell window first`);
      ok(/open\s+a\s+new\s+one\s+\(Start\s+→\s+type\s+\*?PowerShell\*?\s+→\s+Enter\)/i.test(steps), `${file}: a \`/exit\` restart does not say how to open a new window`);
      restarts++;
    }
  }
  ok(restarts >= 4, `expected the restarts in SETUP.md, TROUBLESHOOTING.md and the setup and update skills, found ${restarts}`);
});
