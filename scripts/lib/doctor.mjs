// Pure helpers for doctor, git-identity and get-impeccable: version compare, path warnings, login text, the checklist.
export const IMPECCABLE_VERSION = '4.13.0';

/** The npx arguments that install the pinned design skill into this kit folder. */
export function impeccableArgs() {
  return ['-y', `impeccable@${IMPECCABLE_VERSION}`, 'install', '--providers=claude', '--scope=project'];
}

/** Compares dotted version numbers: 1 when a is newer, -1 when older, 0 when the same. */
export function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/** Plain-words warnings about where the kit folder is. OneDrive syncs files while the kit writes them. */
export function pathWarnings(p) {
  const warnings = [];
  if (/OneDrive/i.test(String(p))) {
    warnings.push('The kit is inside OneDrive, which can lock or move files while the kit uses them. Move the folder to your user folder (see SETUP.md).');
  }
  return warnings;
}

/** `wrangler whoami` exits 0 even when logged out, so the login is judged by its text. */
export function isWranglerLoggedIn(text) {
  return /You are logged in/.test(String(text));
}

export function noreplyEmail(id, login) {
  return `${id}+${login}@users.noreply.github.com`;
}

/** The login and numeric id from `gh api user` output, or null when it is anything else. */
export function parseGhUser(stdout) {
  let user;
  try {
    user = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!user || typeof user.login !== 'string' || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(user.login)) return null;
  if (!Number.isSafeInteger(user.id) || user.id < 1) return null;
  return { login: user.login, id: user.id };
}

/** Each check is {name, ok, fix, warn?}: "✓ name", "✗ name — fix: ...", or for a warning "! name — ...". */
export function formatChecklist(checks) {
  return checks
    .map((c) => {
      if (c.ok) return `✓ ${c.name}`;
      if (c.warn) return `! ${c.name} — ${c.fix}`;
      return `✗ ${c.name} — fix: ${c.fix}`;
    })
    .join('\n');
}

/** The .claude/ paths in `git status --porcelain` output. The design skill must leave none that git would track. */
export function trackedClaudePaths(porcelain) {
  return String(porcelain)
    .split(/\r?\n/)
    .map((line) => line.slice(3).replace(/^"/, '').replace(/"$/, ''))
    .filter((path) => path.startsWith('.claude/'));
}
