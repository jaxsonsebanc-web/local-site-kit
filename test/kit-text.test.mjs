// The agent-facing text: .claude/settings.json, CLAUDE.md, the five skills, and the README, SETUP and docs/ he and
// his Claude read. The tests hold them to the kit's rules: a narrow allow list, commands that match it, scripts,
// docs and anchors that exist, and nothing personal.
import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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

// Each rule is a command the kit text names, written as narrowly as it names it. A `*` stays only where the text
// has a placeholder (a slug, a login or a script name). The impeccable launcher has no rule: the kit runs it only
// through node scripts/design.mjs, in the site's folder.
const INNER = [
  'npm ci', 'npm run doctor', 'node scripts/*',
  'npx wrangler login', 'npx wrangler whoami', 'npx playwright install chromium',
  'git pull', 'git log --oneline ORIG_HEAD..HEAD', 'git diff --name-only ORIG_HEAD HEAD',
  'gh auth login --hostname github.com --git-protocol https --web --skip-ssh-key', 'gh auth status', 'gh auth setup-git',
  'gh api user --jq .login', 'gh repo view *',
  'gh repo create *-site --private --source workspace/sites/* --push', // the handoff repo, in the form /handoff writes it
  'gh api -X PUT repos/*/collaborators/jaxsonsebanc-web', // the invite, pinned to the partner's login
];

// These ask him in every mode, the kit's acceptEdits too (which would otherwise accept rm and Remove-Item in the
// folder). The wrangler delete is the one command the kit names; the other three catch what it never does.
const ASK = [
  'Bash(npx wrangler pages project delete *)', 'Bash(rm *)', 'Bash(rmdir *)',
  'PowerShell(npx wrangler pages project delete *)', 'PowerShell(Remove-Item *)',
];
const KIT_NEVER_NAMES = ['rm *', 'rmdir *', 'Remove-Item *'];

const PARTNER = 'jaxsonsebanc-web'; // the partner's GitHub login, which the invite rule is pinned to

// Deny beats allow, whatever the order or how specific the allow rule is.
const DENY_INNER = [
  'gh repo create *--public*', 'gh repo create *--internal*', // only private repos, ever
  'gh repo edit *', // it can make a repo public
  'gh api -X PUT repos/* *', // the invite with anything after it, like -X PATCH -f visibility=public
  'node scripts/*..*', // a "script" reached through ../ is not one of the kit's scripts
  'gh repo create *..*', // a --source folder reached through ../ is not a site's folder
  'gh api -X PUT repos/*?*', 'gh api -X PUT repos/*#*', // a query or fragment can hide a second login after the pinned one
  'gh repo create *--source*--source*', 'gh repo create * -s*', // a second --source (or -s) would win over the first
];

// The kit code the allowed commands run, anchored at the kit folder with a leading `/`. Never workspace/.
const EDIT_DENY = [
  'Edit(/scripts/**)', 'Edit(/package.json)', 'Edit(/package-lock.json)', 'Edit(/node_modules/**)',
  'Edit(/.claude/settings.json)', 'Edit(/CLAUDE.md)',
  // The rest of the kit's own files: everything outside workspace/ except the impeccable skill, which
  // `npx impeccable install` writes.
  'Edit(/template/**)', 'Edit(/data/**)', 'Edit(/docs/**)', 'Edit(/test/**)', 'Edit(/SETUP.md)', 'Edit(/README.md)',
  'Edit(/LICENSE)', 'Edit(/.gitignore)', 'Edit(/.gitattributes)',
  'Edit(/.claude/skills/setup/**)', 'Edit(/.claude/skills/find-leads/**)', 'Edit(/.claude/skills/build-site/**)',
  'Edit(/.claude/skills/handoff/**)', 'Edit(/.claude/skills/update/**)',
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

test('settings.json denies public repos, visibility changes, scripts outside scripts/ and edits to the kit code', () => {
  const deny = settings().permissions.deny ?? [];
  const expected = [...DENY_INNER.map((x) => `Bash(${x})`), ...DENY_INNER.map((x) => `PowerShell(${x})`), ...EDIT_DENY];
  deepEqual([...deny].sort(), [...expected].sort());
  equal(new Set(deny).size, deny.length, 'no rule is listed twice');
});

test('every Bash rule has its PowerShell twin and the other way round', () => {
  const { allow, deny = [] } = settings().permissions;
  for (const rules of [allow, deny]) {
    const inner = (shell) => rules.filter((r) => r.startsWith(`${shell}(`)).map((r) => r.slice(shell.length + 1, -1)).sort();
    deepEqual(inner('Bash'), inner('PowerShell'));
  }
});

test('the Edit denies cover only the kit code, anchored at the kit folder, and never workspace/', () => {
  const edits = (settings().permissions.deny ?? []).filter((r) => r.startsWith('Edit('));
  ok(edits.length > 0, 'settings.json denies edits to the kit code');
  const tracked = kitFiles();
  for (const rule of edits) {
    const path = /^Edit\(\/(.+)\)$/.exec(rule)?.[1];
    // A bare name or `dir/**` without the leading `/` matches at any depth: a site's own package.json too.
    ok(path, `${rule} must start with "/" so it matches only in the kit folder`);
    // A rule covers a folder when its path, without a trailing `**`, is a prefix of the folder: `.claude/skills/**`
    // and `.claude/**` would cover the impeccable skill, `/**` would cover everything.
    const covered = path.replace(/\*\*$/, '');
    for (const open of ['workspace/', '.claude/skills/impeccable/']) {
      ok(!open.startsWith(covered), `${rule} would stop Claude editing his sites or installing impeccable (${open})`);
    }
    // node_modules is installed by npm ci and never tracked; every other path is kit code that exists.
    if (path === 'node_modules/**') continue;
    const target = path.replace(/\/\*\*$/, '');
    ok(tracked.some((f) => f === target || f.startsWith(`${target}/`)), `${rule} names no tracked kit file`);
  }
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

/**
 * True when a command matches a Claude Code Bash rule (code.claude.com/docs/en/permissions, "Wildcard patterns"):
 * `*` is any text, spaces included, and a rule with no `*` is one exact command. A trailing ` *` also matches the
 * bare command, but only when it is the rule's only `*`.
 */
function matchesRule(command, rule) {
  const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  let body = rule;
  let tail = '';
  if (body.endsWith(' *') && body.indexOf('*') === body.length - 1) {
    body = body.slice(0, -2);
    tail = '( .*)?';
  }
  return new RegExp(`^${body.split('*').map(esc).join('.*')}${tail}$`).test(command);
}

test('matchesRule follows the documented wildcard rules', () => {
  ok(matchesRule('git log', 'git log *') && matchesRule('git log --oneline', 'git log *'), 'a lone trailing * matches the bare command');
  ok(matchesRule('npm --help x', '* --help *') && !matchesRule('npm --help', '* --help *'), 'not when the rule has another *');
  ok(matchesRule('npm run build', 'npm run build') && !matchesRule('npm run build --watch', 'npm run build'), 'no * is exact');
  ok(!matchesRule('lsof', 'ls *'), 'the space before a trailing * is part of the rule');
});

// The impeccable launcher stays on this list though no rule allows it, so a kit text naming it as a command fails.
const COMMAND_START = /^(node|npm|npx|git|gh|\.claude\/skills\/impeccable\/scripts\/impeccable)\s/;

/** The text without fenced code blocks: what he pastes into his own window lives there, not in inline backticks. */
function withoutFences(text) {
  return text.replace(/^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$/gm, '');
}

/**
 * Every command the kit text tells Claude to run, as { file, command }: each inline-code span that starts with a kit
 * program. TROUBLESHOOTING.md is in: CLAUDE.md sends Claude there when something fails. SETUP.md is not: Claude
 * follows it from his home folder, before the restart, where the kit's settings don't load at all.
 */
function namedCommands() {
  const files = kitFiles().filter(
    (f) => f === 'CLAUDE.md' || f === 'docs/TROUBLESHOOTING.md' || /^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(f),
  );
  ok(files.includes('docs/TROUBLESHOOTING.md'), 'docs/TROUBLESHOOTING.md is missing');
  const named = [];
  for (const file of files) {
    for (const [, span] of withoutFences(textOf(file)).matchAll(/`([^`\n]+)`/g)) {
      const command = span.trim();
      if (COMMAND_START.test(command)) named.push({ file, command });
    }
  }
  return named;
}

/** The inner patterns of one shell's rules in a list, like `npm ci` from `Bash(npm ci)`. */
function bashRules(rules = []) {
  return rules.filter((r) => r.startsWith('Bash(')).map((r) => r.slice(5, -1));
}

test('every command the kit text tells Claude to run matches an allow or ask rule as written', () => {
  const { allow, ask } = settings().permissions;
  const rules = [...bashRules(allow), ...bashRules(ask)];
  const named = namedCommands().map(({ file, command }) => ({ file, command: command.replace('<partner>', PARTNER) }));
  for (const { file, command } of named) {
    ok(rules.some((r) => matchesRule(command, r)), `${file}: \`${command}\` matches no allow or ask rule`);
    ok(!/&&|\|\||;|\|/.test(command.replace(/"[^"]*"/g, '""')), `${file}: \`${command}\` chains commands; use one per call`);
  }
  ok(named.length > 20, `expected the skills to name their commands in backticks, found ${named.length}`);
});

test('every allow rule matches a command the kit text tells Claude to run', () => {
  // WebSearch and WebFetch name a whole tool, not a command: the skills use them to check a business has no
  // website, and they run nothing on this computer.
  // The handoff text names the invite with a `<partner>` placeholder; the pinned rule allows only the kit's partner
  // account, so `<partner>` stands for that login when a command is matched.
  const named = namedCommands().map(({ command }) => command.replace('<partner>', PARTNER));
  for (const rule of settings().permissions.allow) {
    if (rule === 'WebSearch' || rule === 'WebFetch') continue;
    const inner = /^(?:Bash|PowerShell)\((.*)\)$/.exec(rule)?.[1];
    ok(inner !== undefined, `${rule} is neither a whole tool nor a Bash or PowerShell rule`);
    ok(named.some((c) => matchesRule(c, inner)), `${rule} matches no command the kit text names: remove it`);
  }
  // The same for the ask rules, except the ones that exist to catch commands the kit never names.
  for (const rule of settings().permissions.ask) {
    const inner = /^(?:Bash|PowerShell)\((.*)\)$/.exec(rule)?.[1];
    if (KIT_NEVER_NAMES.includes(inner)) continue;
    ok(named.some((c) => matchesRule(c, inner)), `${rule} matches no command the kit text names: remove it`);
  }
});

test('the ask list holds the wrangler delete and the file deletes, and nothing the kit names but the wrangler delete', () => {
  const { allow, ask } = settings().permissions;
  deepEqual([...ask].sort(), [...ASK].sort());
  ok(!allow.some((r) => r.includes('wrangler pages project delete')), 'the wrangler delete is asked, never allowed');
  const asks = (shell, c) => ask.filter((r) => r.startsWith(`${shell}(`)).map((r) => r.slice(shell.length + 1, -1)).some((r) => matchesRule(c, r));
  ok(asks('Bash', 'rm -rf workspace'), 'rm -rf workspace asks');
  ok(asks('Bash', 'rmdir workspace'), 'rmdir workspace asks');
  ok(asks('PowerShell', 'Remove-Item -Recurse workspace'), 'Remove-Item -Recurse workspace asks');
  ok(asks('Bash', 'npx wrangler pages project delete bobs-lawn-care'), 'the demo delete asks');
  const hits = namedCommands().map(({ command }) => command.replace('<partner>', PARTNER)).filter((c) => asks('Bash', c));
  ok(hits.length > 0 && hits.every((c) => c.startsWith('npx wrangler pages project delete')), `kit text names asked commands: ${hits}`);
});

test('no command the kit text tells Claude to run is denied', () => {
  const deny = bashRules(settings().permissions.deny);
  for (const { file, command } of namedCommands()) {
    const hit = deny.find((r) => matchesRule(command, r));
    ok(!hit, `${file}: \`${command}\` is denied by ${hit}`);
  }
});

test('/handoff makes a private repo; a public or internal repo, or a visibility change, is denied', () => {
  const { allow, deny } = settings().permissions;
  const allowed = (c) => bashRules(allow).some((r) => matchesRule(c, r)) && !bashRules(deny).some((r) => matchesRule(c, r));
  const denied = (c) => bashRules(deny).some((r) => matchesRule(c, r));
  ok(allowed('gh repo create bobs-lawn-care-site --private --source workspace/sites/bobs-lawn-care --push'), 'the handoff repo');
  ok(allowed('gh api -X PUT repos/me/bobs-lawn-care-site/collaborators/jaxsonsebanc-web'), 'the partner invite');
  for (const c of [
    'gh api -X PUT repos/me/bobs-lawn-care-site/collaborators/someone-else',
    'gh repo create bobs-lawn-care-site --private',
    'gh repo create x --private --source . --push',
    'gh repo create notes --private --source workspace/sites/x --push',
  ]) {
    ok(!allowed(c), `\`${c}\` must not be allowed`);
  }
  for (const c of [
    'gh repo create x --public --source workspace/sites/y --push',
    'gh repo create --public x',
    'gh repo create x --internal --source workspace/sites/y --push',
    'gh repo edit me/x --visibility public --accept-visibility-change-consequences',
    'gh repo edit',
    'gh api -X PUT repos/me/x/collaborators/jaxsonsebanc-web -X PATCH -f visibility=public',
    'gh repo create x-site --private --source workspace/sites/../.. --push',
    'gh api -X PUT repos/me/x-site/collaborators/evil?a=/collaborators/jaxsonsebanc-web',
    'gh api -X PUT repos/me/x-site/collaborators/evil#a=/collaborators/jaxsonsebanc-web',
    'gh repo create x-site --private --source workspace/sites/y --push --source C:/other --push',
    'gh repo create x-site --private --source workspace/sites/y -s C:/other --push',
    'gh repo create x-site --private --source workspace/sites/y -s=C:/other --push',
    'gh repo create x-site --private --source workspace/sites/y -sC:/other --push',
  ]) {
    ok(denied(c), `\`${c}\` must be denied`);
  }
});

test('node scripts/ runs only the kit\'s own scripts, never a file reached through ../', () => {
  const { allow, deny } = settings().permissions;
  ok(bashRules(allow).some((r) => matchesRule('node scripts/../workspace/x.mjs', r)), 'the allow rule alone would let it through');
  for (const c of ['node scripts/../workspace/x.mjs', 'node scripts/lib/../../workspace/x.mjs', 'node scripts/..\\workspace\\x.mjs']) {
    ok(bashRules(deny).some((r) => matchesRule(c, r)), `\`${c}\` must be denied`);
  }
});

// The owner's names are kept out of this public repo as hashes of single lowercase words, so this file doesn't
// name them. The handle `<first><last>-web` splits into two words, neither of which is a name.
const BANNED_NAME_HASHES = new Set([
  '894d1be317f6562ab1eb2f1a8af46a1fef592f67133e82d20dd775b99b993af0',
  'e478202760a01c80c247870b7e7d9f9f9352b4c6009cf8204fb78196cd95ef4f',
]);

/** True when any whole word of the text (lowercased, split on non-letters-or-digits) hashes into the set. */
function hasBannedName(text, hashes = BANNED_NAME_HASHES) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).some((w) => hashes.has(createHash('sha256').update(w).digest('hex')));
}

test('the banned-name helper bites on a whole word, in any case, and not on a longer word', () => {
  const hashes = new Set([createHash('sha256').update('example').digest('hex')]);
  ok(hasBannedName('An Example here', hashes), 'flags the word in any case');
  ok(!hasBannedName('examples', hashes), 'leaves a longer word alone');
  ok(!hasBannedName('jaxsonsebanc-web'), 'the partner handle is no name');
});

test('no kit file names the owner, his emails or a machine path', () => {
  const banned = /@gmail\.com|C:\\Users\\|\/c\/Users\//;
  for (const file of kitFiles()) {
    const text = textOf(file);
    if (text === null) continue;
    ok(!hasBannedName(text), `${file} contains a banned name`);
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

test("PERMISSIONS.md doesn't list the design skill's launcher among the allowed commands: it runs through node scripts/", () => {
  const doc = textOf('docs/PERMISSIONS.md');
  const start = doc.indexOf('## What Claude may do without asking');
  const allowed = doc.slice(start, doc.indexOf('\n## ', start));
  ok(start >= 0 && allowed.includes('`node scripts/`'), 'the allowed-commands section is where this test expects it');
  ok(!allowed.includes('impeccable/scripts/impeccable'), 'PERMISSIONS.md still allows the impeccable launcher directly');
});

test('PERMISSIONS.md says some commands are blocked outright, like making a public GitHub repo', () => {
  const doc = textOf('docs/PERMISSIONS.md');
  ok(/blocked/i.test(doc) && /public GitHub repo/i.test(doc), 'PERMISSIONS.md names a blocked command: a public GitHub repo');
  ok(/even if (you|anyone|someone)[^.]*ask/i.test(doc), 'PERMISSIONS.md says Claude can\'t run them even if asked');
  for (const removed of ['`git add`', '`git commit`', '`git init`', '`git push`', '`npx astro`']) {
    ok(!doc.includes(removed), `PERMISSIONS.md still lists ${removed}, which the kit no longer allows`);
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

test("/setup checks the Cloudflare login live, not with the starting check-up's line", () => {
  // The starting check-up reads the login through the kit's own Wrangler, which step 1 installs, so on a fresh
  // copy of the kit its `Cloudflare login` line is ✗ even when he is logged in. Task 13's run went to the sign-up
  // step on a logged-in PC. Step 6 checks with `npx wrangler whoami` after step 1 has run.
  const text = textOf('.claude/skills/setup/SKILL.md');
  const start = text.slice(text.indexOf('## Start'), text.indexOf('## 1.'));
  ok(/check\*\* for steps 1–4 and 7 below/.test(start), 'the starting check-up is the check for steps 1-4 and 7 only');
  const step6 = text.slice(text.indexOf('## 6.'), text.indexOf('## 7.'));
  const check = step6.slice(0, step6.indexOf('- Do:'));
  ok(check.includes('`npx wrangler whoami`'), "step 6's check runs npx wrangler whoami");
  ok(/"You are logged in"/.test(check) && /skip/i.test(check), "step 6's check skips on the logged-in text");
  ok(!/`Cloudflare login` is `✓`/.test(check), "step 6's check no longer reads the starting check-up");
});

test('/setup skips the GitHub sign-up and login when only the git name is missing', () => {
  // Step 7 runs when either line is ✗. When GitHub login is already ✓ and only the git name is ✗, sending him
  // through sign-up and `gh auth login` again makes him re-authorize an account that already works.
  const text = textOf('.claude/skills/setup/SKILL.md');
  const step7 = text.slice(text.indexOf('## 7.'), text.indexOf('## 8.'));
  const firstLogin = step7.indexOf('github.com/signup');
  ok(firstLogin !== -1, 'step 7 sends him to sign up');
  const before = step7.slice(0, firstLogin);
  ok(/`GitHub login` is already `✓`[\s\S]*skip to 4/.test(before), 'step 7 skips to its git commands when GitHub login is already ✓');
});

test('/build-site runs impeccable through node scripts/design.mjs, rolls the direction and hides its setup notice', () => {
  // The launcher run from the kit folder reads PRODUCT.md from the kit folder, so concept-seed fails there; design.mjs
  // runs it in the site's folder with no cd and no "..".
  const text = textOf('.claude/skills/build-site/SKILL.md');
  ok(!/`\.claude\/skills\/impeccable\/scripts\/impeccable\s/.test(text), 'build-site names a launcher command, which no rule allows');
  const step6 = text.slice(text.indexOf('## 6.'), text.indexOf('## 7.'));
  ok(step6.includes('`node scripts/design.mjs <slug> concept-seed --scope direction --mode persuade`'), 'step 6 rolls through design.mjs');
  ok(step6.includes('`node scripts/design.mjs <slug> context`'), 'step 6 reads the context through design.mjs');
  ok(/"you pick"[\s\S]{0,40}assigned/.test(step6), '"you pick" takes the assigned direction');
  ok(/serve-question/.test(step6) && /finish-reviewer/.test(step6) && /documenter/.test(step6), 'step 6 says what it leaves out');
  ok(/setup issues/.test(step6) && /Don't show him/.test(step6), 'step 6 hides the setup-issues line');
});

test("/build-site step 6 asks him none of impeccable's questions: no init interview and no new-work ask round", () => {
  // impeccable's new-work.md step 2 ("Ask what will change the work") puts 2-3 product questions to him. A step 6
  // that is only silent on it doesn't override it, so it has to name it.
  const text = textOf('.claude/skills/build-site/SKILL.md');
  const step6 = text.slice(text.indexOf('## 6.'), text.indexOf('## 7.'));
  const item1 = /^1\. [\s\S]*?(?=^2\. )/m.exec(step6)?.[0].replace(/\s+/g, ' ') ?? '';
  ok(item1.includes('PRODUCT.md'), 'step 6.1 writes PRODUCT.md');
  ok(item1.includes("Don't interview him: this replaces impeccable's init."), 'step 6.1 replaces the init interview');
  ok(
    /Don't ask him impeccable's product questions either \(its new-work step 2[^)]*\): FACTS\.md and PRODUCT\.md answer them\./.test(item1),
    "step 6.1 overrides new-work's ask round by name",
  );
});

test('/build-site step 6 sends him no confirmation question and never asks refresh, overwrite or merge for DESIGN.md', () => {
  // new-work.md step 2 says "Skip settled facts, not the confirmation", so a literal reader still sends one compact
  // confirmation. Its step 7 asks refresh, overwrite or merge whenever a DESIGN.md exists, and item 8 always writes
  // one before the build: without these lines he'd get that question on every build and every re-run.
  const text = textOf('.claude/skills/build-site/SKILL.md');
  const step6 = text.slice(text.indexOf('## 6.'), text.indexOf('## 7.'));
  const item1 = /^1\. [\s\S]*?(?=^2\. )/m.exec(step6)?.[0].replace(/\s+/g, ' ') ?? '';
  ok(
    /Don't send him a confirmation question either[^.]*: FACTS\.md settles the facts, so go straight on\./.test(item1),
    'step 6.1 rules out the compact confirmation',
  );
  const item8 = /^8\. [\s\S]*?(?=\n\n)/m.exec(step6)?.[0].replace(/\s+/g, ' ') ?? '';
  ok(item8.includes('DESIGN.md'), 'step 6.8 writes DESIGN.md');
  ok(/This DESIGN\.md is the one\./.test(item8), "step 6.8's DESIGN.md is final");
  ok(/[Nn]ever ask him[^.]*refresh, overwrite or merge/.test(item8), 'step 6.8 overrides the refresh/overwrite/merge ask by name');
  ok(
    /On a re-run, update DESIGN\.md yourself only when the direction changed, and run no documenter\./.test(item8),
    'a re-run updates DESIGN.md itself and runs no documenter',
  );
});

test('/build-site step 6 lists its own directions before the roll, reads ASSIGNED INDEX against them, and offers 3 in chat', () => {
  // concept-seed's ASSIGNED INDEX numbers a list it never prints: impeccable's new-work-world steps 1-3 build that
  // list first. Its PRESENTATION block sends the hand to the decision page, which step 6 replaces with 3 chat lines.
  const text = textOf('.claude/skills/build-site/SKILL.md');
  const step6 = text.slice(text.indexOf('## 6.'), text.indexOf('## 7.')).replace(/\s+/g, ' ');
  const list = step6.indexOf('`reference/new-work-world.md` steps 1 to 3');
  const saved = step6.indexOf('`workspace/sites/<slug>/.impeccable/directions.md`');
  const roll = step6.indexOf('`node scripts/design.mjs <slug> concept-seed --scope direction --mode persuade`');
  const index = step6.indexOf('`ASSIGNED INDEX`');
  ok(list !== -1 && saved !== -1 && roll !== -1 && index !== -1, 'step 6 names the grounded list, where it goes, the roll and ASSIGNED INDEX');
  ok(list < saved && saved < roll && roll < index, 'the list is made and written down first, then the roll, then ASSIGNED INDEX');
  ok(/`ASSIGNED INDEX` is a number in the list you wrote/.test(step6), 'ASSIGNED INDEX is read against that list');
  ok(/PRESENTATION block \([^)]*`serve-question`\) doesn't apply/.test(step6), "the roll's PRESENTATION block is overridden by name");
  ok(/`detect` and `first-viewport` are optional/.test(step6), "step 6 says which of impeccable's step 7 checks are optional");
});

test('/find-leads counts a search that worked but never mentions the business as confirmed, never unsure', () => {
  // Task 12 found the two bullets readable both ways: the strict reading sent 12 of 20 to unsure.
  const text = textOf('.claude/skills/find-leads/SKILL.md');
  const confirmed = /^ {3}- `confirmed_no_site`:[\s\S]*?(?=^ {3}- `)/m.exec(text)?.[0];
  const unsure = /^ {3}- `unsure`:[\s\S]*?(?=^\d\.)/m.exec(text)?.[0];
  ok(confirmed && unsure, 'the skill has both bullets');
  ok(/no result mentions the business at all/.test(confirmed), 'confirmed_no_site covers results that never mention the business');
  ok(!/nothing usable|you can't tell,/.test(unsure), 'unsure no longer has the catch-all wording');
  ok(/failed/.test(unsure) && /no results/.test(unsure) && /can't tell whether/.test(unsure), 'unsure is only a failed or empty search, or a possible own site');
});

test('/find-leads settles a name-matching domain with no town or phone as unsure, by naming it as the example', () => {
  // By the bold "counts only if" rule it doesn't count, so it read as confirmed_no_site; it may still be his own site.
  const text = textOf('.claude/skills/find-leads/SKILL.md');
  const unsure = /^ {3}- `unsure`:[\s\S]*?(?=^\d\.)/m.exec(text)?.[0].replace(/\s+/g, ' ') ?? '';
  ok(
    /a result whose domain matches the business's name but shows no town or phone is `unsure`, not `confirmed_no_site`/.test(unsure),
    'the unsure bullet names the name-matching domain with no town or phone as its example',
  );
});

test('/build-site leaves the Street View entry of raw.images off the photos, and expects small photos skipped', () => {
  // A real listing's raw.images was [{"title":"All",…},{"title":"Street View & 360°",…}]; Task 12 put the second on a demo.
  const text = textOf('.claude/skills/build-site/SKILL.md');
  const step5 = text.slice(text.indexOf('## 5.'), text.indexOf('## 6.'));
  ok(/except one whose `title` is "Street View & 360°"/.test(step5), 'step 5 leaves out the Street View entry by its title');
  ok(/under 300 px wide/.test(step5), 'step 5 says get-photos skips small photos');
});

test("no kit file uses node:fs's synchronous rm, which silently skips non-ASCII paths on Windows", () => {
  // On Node 25 for Windows it does nothing on a path like "lsk tést-", with no error. The name is built from two
  // parts so this file never names it, and only a call or an import counts: the notes that warn about it stay.
  const name = 'rm' + 'Sync';
  const use = new RegExp(`\\b${name}\\s*\\(|\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*['"](node:)?fs['"]`);
  const code = kitFiles().filter((f) => /\.[cm]?js$/.test(f));
  ok(code.length > 20, `expected the kit's scripts and tests, found ${code.length}`);
  for (const file of code) {
    ok(!use.test(textOf(file) ?? ''), `${file} uses ${name}: delete with unlinkSync, rmdirSync or await rm from node:fs/promises`);
  }
});

test('the kit never tells Claude to delete a file: script next steps name no Delete', () => {
  for (const file of ['scripts/save-config.mjs', 'scripts/scrape.mjs', 'scripts/smoke-test.mjs']) {
    ok(!/`[^`]*\bDelete\b/.test(textOf(file)), `${file} still has a message that says Delete`);
  }
  ok(textOf('scripts/save-config.mjs').includes('config-damaged.json'), 'save-config tells him to rename the damaged config');
  ok(textOf('scripts/scrape.mjs').includes('config-damaged.json'), 'scrape tells him to rename the damaged config');
});

test('the docs carry the pre-send fixes: manual mode, S mode, deletes ask first, the Indiana rules', () => {
  const readme = textOf('README.md');
  ok(readme.includes('claude --permission-mode manual'), 'README starts Claude in manual mode');
  ok(readme.includes("SetEnvironmentVariable('PATH'"), 'README has the PATH fix');
  ok(readme.includes('docs/TROUBLESHOOTING.md#s-mode'), 'README links the S mode section');
  const trouble = textOf('docs/TROUBLESHOOTING.md');
  ok(/^## S mode$/m.test(trouble) && /^## School or work computers$/m.test(trouble), 'TROUBLESHOOTING has both new sections');
  ok(trouble.includes('https://support.microsoft.com/en-us/windows/experience/platform-variants/switching-out-of-s-mode-in-windows'), 'TROUBLESHOOTING links the Microsoft S mode steps');
  ok(trouble.includes("SetEnvironmentVariable('PATH'"), 'TROUBLESHOOTING has the PATH fix');
  for (const doc of ['SETUP.md', 'docs/PERMISSIONS.md']) {
    const text = textOf(doc).replace(/\s+/g, ' ');
    ok(text.includes('Shift+Tab') && text.includes('manual mode on'), `${doc} says how to get back to manual mode`);
  }
  const calling = textOf('docs/CALLING-RULES.md');
  ok(calling.includes('24-5-12-25') && calling.includes('24-5-12-8'), 'CALLING-RULES names the Indiana laws');
  for (const url of [
    'https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-310/section-310.6',
    'https://www.ecfr.gov/current/title-47/chapter-I/subchapter-B/part-64/subpart-L/section-64.1200',
    'https://docs.fcc.gov/public/attachments/FCC-03-153A1.pdf',
    'https://iga.in.gov/ic/2026/Title_24/Article_5.pdf',
  ]) {
    ok(calling.includes(url), `CALLING-RULES links ${url}`);
  }
  ok(!calling.includes("whatever you're selling"), 'CALLING-RULES no longer says whatever you are selling');
  const claude = textOf('CLAUDE.md');
  ok(claude.includes('Deleting asks first') && claude.includes('GitHub username'), 'CLAUDE.md says deletes ask first and allows the GitHub username');
  ok(textOf('.claude/skills/handoff/SKILL.md').includes('delete the demo for'), 'handoff tells him how to ask for the demo delete');
});

test('Claude warns him before a permission question, since it cannot talk while one is open', () => {
  const flat = (file) => textOf(file).replace(/\s+/g, ' ');
  const handoff = flat('.claude/skills/handoff/SKILL.md');
  ok(handoff.includes('Before you run it, tell him Claude Code may ask permission for this invite, and Yes is right if the question names his partner\'s username.'), 'handoff step 5 warns him first');
  ok(handoff.includes('Before you run it, tell him Claude Code will ask, and Yes is right if the question names `<slug>`.'), 'handoff step 6 warns him first');
  ok(flat('CLAUDE.md').includes('Before you run it, tell him Claude Code will ask, and Yes is right if the question names `<slug>`.'), 'CLAUDE.md warns him before the demo delete');
  ok(flat('docs/PERMISSIONS.md').includes('says *manual mode on*, then type **done**, and Claude runs it again.'), 'PERMISSIONS.md has him type done');
  const calling = flat('docs/CALLING-RULES.md');
  ok(calling.includes('Chennette v. Porch.com, 50 F.4th 1217 (9th Cir. 2022)'), 'CALLING-RULES cites the appeals court case');
  ok(textOf('scripts/save-config.mjs').includes('so the step is to rename it first.'), 'the save-config comment says rename');
});
