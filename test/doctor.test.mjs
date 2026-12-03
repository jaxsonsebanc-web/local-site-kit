import { test } from 'node:test';
import { deepEqual, equal, match, ok, rejects } from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  IMPECCABLE_VERSION,
  compareVersions,
  formatChecklist,
  impeccableArgs,
  isWranglerLoggedIn,
  noreplyEmail,
  parseGhUser,
  pathWarnings,
  claudePathsInStatus,
  newClaudePaths,
  summarize,
} from '../scripts/lib/doctor.mjs';
import { checkShellArgs, run } from '../scripts/lib/run.mjs';
import { cleanupSmoke, smokeName } from '../scripts/smoke-test.mjs';

const ROOT = resolve(import.meta.dirname, '..');

async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('compareVersions orders dotted numbers', () => {
  equal(compareVersions('22.23.4', '22.9.0'), 1);
  equal(compareVersions('22.23.4', '22.23.4'), 0);
  equal(compareVersions('20.11.1', '22.23.4'), -1);
  equal(compareVersions('22.23', '22.23.0'), 0);
});

test('pathWarnings flags OneDrive in any spelling and nothing else', () => {
  equal(pathWarnings('C:\\Users\\a\\OneDrive\\Documents\\local-site-kit').length, 1);
  equal(pathWarnings('C:\\Users\\a\\OneDrive - School\\kit').length, 1);
  equal(pathWarnings('C:\\Users\\a\\onedrive\\kit').length, 1);
  deepEqual(pathWarnings('C:\\Users\\José Pérez\\local-site-kit'), []);
});

test('isWranglerLoggedIn reads the text, not the exit code', () => {
  ok(isWranglerLoggedIn('You are logged in with an OAuth Token'));
  ok(!isWranglerLoggedIn('You are not authenticated. Please run `wrangler login`.'));
});

test('noreplyEmail builds the GitHub no-reply address', () => {
  equal(noreplyEmail(123, 'kid-dev'), '123+kid-dev@users.noreply.github.com');
});

test('parseGhUser takes a login and a numeric id, and nothing else', () => {
  deepEqual(parseGhUser('{"login":"kid-dev","id":123,"name":"x"}'), { login: 'kid-dev', id: 123 });
  equal(parseGhUser('not json'), null);
  equal(parseGhUser('{"login":"kid dev","id":1}'), null);
  equal(parseGhUser('{"login":"kid-dev","id":"abc"}'), null);
  equal(parseGhUser('{"message":"Requires authentication"}'), null);
});

test('formatChecklist writes a tick, a cross with its fix, or a warning', () => {
  equal(
    formatChecklist([{ name: 'Node', ok: true }, { name: 'GitHub login', ok: false, fix: 'run /setup' }]),
    '✓ Node\n✗ GitHub login — fix: run /setup',
  );
  equal(
    formatChecklist([{ name: 'Kit folder location', ok: false, warn: true, fix: 'Move it out of OneDrive.' }]),
    '! Kit folder location — Move it out of OneDrive.',
  );
});

test('impeccableArgs pins the version and passes the shell check', () => {
  deepEqual(impeccableArgs(), ['-y', 'impeccable@4.13.0', 'install', '-y', '--providers=claude', '--scope=project']);
  equal(IMPECCABLE_VERSION, '4.13.0');
  checkShellArgs(impeccableArgs());
});

test('claudePathsInStatus lists only .claude/ paths in git status output', () => {
  deepEqual(claudePathsInStatus(' M package.json\n?? notes.txt\n'), []);
  deepEqual(claudePathsInStatus('?? .claude/skills/x/SKILL.md\n M package.json\n?? "src/.claude-x"\n'), ['.claude/skills/x/SKILL.md']);
  deepEqual(claudePathsInStatus('?? ".claude/commands/h\\303\\251.md"\n'), ['.claude/commands/h\\303\\251.md']);
});

test('newClaudePaths fails only on .claude/ paths that are new after the install', () => {
  const mine = ' M .claude/commands/mine.md\n?? .claude/notes.md\n';
  deepEqual(newClaudePaths(mine, mine + ' M package.json\n'), []);
  deepEqual(newClaudePaths('', ''), []);
  deepEqual(newClaudePaths(mine, mine + '?? .claude/x\n'), ['.claude/x']);
  deepEqual(newClaudePaths('', '?? .claude/skills/impeccable/SKILL.md\n'), ['.claude/skills/impeccable/SKILL.md']);
});

test('summarize: exit 0 and "All set." for all passing or only a warning, exit 1 for any failed check', () => {
  const all = 'All set. Type /find-leads to find businesses.';
  deepEqual(summarize([{ name: 'a', ok: true }, { name: 'b', ok: true }]), { exitCode: 0, closingLine: all });
  deepEqual(summarize([{ name: 'a', ok: true }, { name: 'w', ok: false, warn: true, fix: 'x' }]), { exitCode: 0, closingLine: all });
  const bad = summarize([{ name: 'a', ok: true }, { name: 'b', ok: false, fix: 'run /setup' }, { name: 'w', ok: false, warn: true, fix: 'x' }]);
  equal(bad.exitCode, 1);
  ok(!bad.closingLine.startsWith('All set'));
});

test('smokeName is lsk-smoke- plus six lowercase letters or digits, and differs each time', () => {
  const names = new Set(Array.from({ length: 20 }, smokeName));
  ok(names.size > 1);
  for (const n of names) match(n, /^lsk-smoke-[a-z0-9]{6}$/);
});

// A fake wrangler that answers a project list and records the delete calls.
function fakeWrangler(names, { listCode = 0, deleteCode = 0 } = {}) {
  const calls = [];
  const impl = async (args) => {
    calls.push(args.slice(0, 3).join(' '));
    if (args[2] === 'list') {
      return { code: listCode, stdout: `banner\n${JSON.stringify(names.map((n) => ({ 'Project Name': n, 'Project Domains': `${n}.pages.dev` })))}`, stderr: '' };
    }
    return { code: deleteCode, stdout: '', stderr: '' };
  };
  impl.calls = calls;
  return impl;
}

test('cleanupSmoke deletes our own listed project, then the folder', async () => {
  await withTemp(async (dir) => {
    const smokeDir = join(dir, '.smoke');
    await mkdir(smokeDir);
    await writeFile(join(smokeDir, 'a.txt'), 'x');
    const w = fakeWrangler(['lsk-smoke-abc123', 'other-project']);
    const r = await cleanupSmoke({ project: 'lsk-smoke-abc123', smokeDir, wranglerImpl: w });
    deepEqual(r, { deleted: true, warning: null, folderWarning: null });
    deepEqual(w.calls, ['pages project list', 'pages project delete']);
    ok(!existsSync(smokeDir));
  });
});

test('cleanupSmoke does not delete when our project is not in the list', async () => {
  await withTemp(async (dir) => {
    const w = fakeWrangler(['other-project']);
    const r = await cleanupSmoke({ project: 'lsk-smoke-abc123', smokeDir: join(dir, '.smoke'), wranglerImpl: w });
    deepEqual(r, { deleted: false, warning: null, folderWarning: null });
    deepEqual(w.calls, ['pages project list']);
  });
});

test('cleanupSmoke refuses any name without the lsk-smoke- prefix, without calling wrangler', async () => {
  await withTemp(async (dir) => {
    const w = fakeWrangler(['joes-lawn']);
    await rejects(cleanupSmoke({ project: 'joes-lawn', smokeDir: join(dir, '.smoke'), wranglerImpl: w }), /lsk-smoke-/);
    deepEqual(w.calls, []);
  });
});

test('cleanupSmoke turns a failed list or delete into a warning that names the project', async () => {
  await withTemp(async (dir) => {
    const badList = await cleanupSmoke({ project: 'lsk-smoke-abc123', smokeDir: join(dir, 'a'), wranglerImpl: fakeWrangler([], { listCode: 1 }) });
    equal(badList.deleted, false);
    match(badList.warning, /lsk-smoke-abc123/);
    match(badList.warning, /dash\.cloudflare\.com/);
    const badDelete = await cleanupSmoke({ project: 'lsk-smoke-abc123', smokeDir: join(dir, 'b'), wranglerImpl: fakeWrangler(['lsk-smoke-abc123'], { deleteCode: 1 }) });
    equal(badDelete.deleted, false);
    match(badDelete.warning, /lsk-smoke-abc123/);
  });
});

test('cleanupSmoke keeps the project warning when the folder cannot be removed, and warns about the folder too', async () => {
  await withTemp(async (dir) => {
    const rmImpl = async () => {
      throw new Error('EBUSY');
    };
    const r = await cleanupSmoke({
      project: 'lsk-smoke-abc123',
      smokeDir: join(dir, '.smoke'),
      wranglerImpl: fakeWrangler(['lsk-smoke-abc123'], { deleteCode: 1 }),
      rmImpl,
    });
    equal(r.deleted, false);
    match(r.warning, /lsk-smoke-abc123/);
    match(r.folderWarning, /They do no harm; your partner can remove them/);
    ok(!/Delete/.test(r.folderWarning), r.folderWarning);
  });
});

test('cleanupSmoke with no project only removes the folder', async () => {
  await withTemp(async (dir) => {
    const w = fakeWrangler([]);
    const r = await cleanupSmoke({ project: null, smokeDir: join(dir, '.smoke'), wranglerImpl: w });
    deepEqual(r, { deleted: false, warning: null, folderWarning: null });
    deepEqual(w.calls, []);
  });
});

test('git-identity says so when a global email is already set, and changes nothing', async () => {
  await withTemp(async (dir) => {
    const file = join(dir, 'gitconfig');
    await writeFile(file, '[user]\n\tname = Test Person\n\temail = test@example.invalid\n');
    const r = await run(process.execPath, [join(ROOT, 'scripts', 'git-identity.mjs')], { env: { ...process.env, GIT_CONFIG_GLOBAL: file } });
    equal(r.code, 0);
    match(r.stdout, /^✓ Git name already set/);
  });
});
