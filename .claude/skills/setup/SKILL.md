---
name: setup
description: Sets up the kit on this computer - installs the tools, asks for his town and his partner's GitHub name, logs in to Cloudflare and GitHub, runs a real test, and ends with a check-up. Use when he types /setup, or when a script says "Run /setup". Safe to run again; it skips what's already done.
---

# /setup

Get everything the kit needs working, one step at a time. Each step is: **check** (already done? say so in
one line and skip it), **do**, **verify**. Before each step, say in one plain line what you're doing, like
"Step 3 of 9: downloading the map search tool." After it, one line on how it went.

A **human step** is something only he can do (signing up, clicking Allow). Give it as numbered clicks with
the link, then wait until he types "done".

Run every command from the kit folder, one per tool call, exactly as written here.

## Start: the check-up

Run `npm run doctor`. It prints one line per check: `✓` done, `✗` not done (with its fix), `!` a warning.
It exits 1 when any line is `✗`. On a first run that's expected; don't treat it as a failure. Use its lines as
the **check** for steps 1–4 and 7 below (step 6 checks for itself). If the `Node`, `Git` or `GitHub CLI` line
is `✗`, stop: those come from SETUP.md. Do SETUP.md's install step for the missing tool, then have him restart
in a new window, because the old window never sees the new tool: type `/exit`, close the PowerShell window, open a new one (Start → type
PowerShell → Enter), paste `cd "$HOME\local-site-kit"; claude`, and type `/setup` again.

If the `Kit folder location` line is `!`, read it to him. It's a warning, not a stop.

## 1. Kit packages

- Check: `Kit packages` is `✓`.
- Do: `npm ci` (it installs exactly the versions the kit lists and changes no kit file)
- Verify: it ends without an error (lines starting "npm error" or "npm ERR!"). On an error, see
  `docs/TROUBLESHOOTING.md#npm-errors`.

## 2. Screenshot browser

- Check: `Screenshot browser` is `✓`.
- Do: `npx playwright install chromium` (a big download; tell him it can take a few minutes).
- Verify: it ends without an error.

## 3. Map search tool

- Check: the `Map scraper` line is `✓`.
- Do: `node scripts/get-scraper.mjs`
- Verify: it prints a `✓` line.

## 4. Design skill

- Check: `Design skill` is `✓`.
- Do: `node scripts/get-impeccable.mjs`
- Verify: it prints a `✓` line. If it says "Tell your partner.", stop and tell him to send that message to his
  partner.

## 5. His area and his partner

- Check: read `workspace/config.json` if it exists. Skip this step when it has a `homeTown`, a `state` and a
  `partnerGithub`.
- Do: ask him these three, in chat, one message:
  1. "What town and state do you live in?"
  2. "Which nearby towns would you drive to? Name up to 8, or say 'you pick'." For "you pick", suggest 3–8
     towns within about 20 minutes of his town and let him say yes or change them.
  3. "What's your partner's GitHub username?" (He can ask his partner for it.)

  Then save them, writing each town as `Town, ST`:
  `node scripts/save-config.mjs --home "<Town, ST>" --nearby "<Town, ST>; <Town, ST>" --partner <github-user>`
- Verify: it prints `✓ Saved your settings`. A `✖` line names what to fix; ask him again for just that one.

## 6. Cloudflare (where his demo sites live)

- Check: run `npx wrangler whoami`, and skip this step when its output contains "You are logged in". (The
  starting check-up can't see this login before step 1 installs the kit's packages, so don't use its line.)
  Never repeat anything else it prints.
- Do:
  1. Human step. Tell him:
     1. Open https://dash.cloudflare.com/sign-up
     2. Type your email and a password, then click **Sign up**.
     3. Open the email Cloudflare sends you and click the link in it to verify your address.
     4. Come back here and type **done**. (If you already have a Cloudflare account, just type done.)
  2. After "done", run `npx wrangler login` with `run_in_background`. Tell him: "A browser tab will open and
     ask you to let Wrangler use your Cloudflare account. Click **Allow**, then come back here."
  3. When the background command finishes, run `npx wrangler whoami`.
- Verify: its output contains "You are logged in". Judge it by that text only: it exits 0 even when logged
  out. Its output has his email and an account id: never repeat any of it. Say only "Cloudflare: logged in".

## 7. GitHub (where finished sites go for his partner)

- Check: `GitHub login` is `✓` and `Git name for commits` is `✓`.
- Do: if `GitHub login` is already `✓` (only the git name is `✗`), skip to 4.
  1. Human step. Tell him:
     1. Open https://github.com/signup
     2. Follow the steps to make an account (email, password, username), and verify your email.
     3. Come back here and type **done**. (If you already have a GitHub account, just type done.)
  2. After "done", run `gh auth login --hostname github.com --git-protocol https --web --skip-ssh-key` with
     `run_in_background`.
  3. Read its output so far. It shows a one-time code like `ABCD-1234`. Tell him: "Open
     https://github.com/login/device, type the code **ABCD-1234** (use the real one), click **Continue**, then
     **Authorize**. Type **done** here when it says you're all set."
  4. After "done", run `gh auth status`. Then `gh auth setup-git`. Then `node scripts/git-identity.mjs`.
- Verify: `gh auth status` exits 0, and `git-identity` prints a `✓` line. Say only "GitHub: logged in".

### If a login hasn't finished after 3 minutes

The browser step may not have reached Claude's window. Stop the background command first, then give him a
command to paste into a second PowerShell window (Start → type PowerShell → Enter):

- Cloudflare: `cd "$HOME\local-site-kit"; npx.cmd wrangler login`
- GitHub: `gh auth login --hostname github.com --git-protocol https --web --skip-ssh-key`

Tell him to finish the browser step there. For GitHub: if it asks *Authenticate Git with your GitHub credentials?*,
type Y and press Enter. When it shows a code like `ABCD-1234`, copy it, press Enter to open the browser, paste the
code, then click **Continue** and **Authorize**. Then tell him to close that window and type **done** here, and run
the step's verify. Use `npx.cmd` in anything he pastes, never `npx`: his own PowerShell may refuse to run `npx`.
If it still fails, see `docs/TROUBLESHOOTING.md#cloudflare-login` or `#github-login`.

## 8. Real test

- Check: if every line of the starting check-up was already `✓`, setup has passed here before. Skip this step
  unless he asks for it.
- Do: run `node scripts/smoke-test.mjs` with `run_in_background`. Tell him: "Now a real test: a small map
  search in your town, a practice site, and a practice deploy to your Cloudflare, which gets deleted at the
  end. It takes a few minutes."
- Verify: every line is `✓` or `-`. Relay a `!` line as it is: it names a leftover practice project and says
  how to delete it. On a `✖` line, relay it with its next step and see `docs/TROUBLESHOOTING.md`.

## 9. Final check-up

- Do: `npm run doctor`
- Verify by its exit code. 0: tell him "You're all set up." and that his next step is to type `/find-leads`.
  1: relay only the `✗` lines, one at a time, each with its fix in plain words. Do the fix (or redo its step
  above), then run `npm run doctor` again.
