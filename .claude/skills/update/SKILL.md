---
name: update
description: Gets the newest version of the kit - pulls it from GitHub, reinstalls what changed, runs the check-up, and says in plain words what's new. Use when he types /update, or his partner tells him to update the kit.
---

# /update

Run every command from the kit folder, one per tool call, exactly as written here. Say in one plain line what
you're doing before each step.

## 1. Get the new version

Run `git pull`.

- It fails, or mentions a conflict: stop here. Don't try to fix it, and don't run any other git command. Tell
  him: "The update couldn't be applied cleanly. Send your partner the lines below." Then show him the lines
  `git pull` printed.
- It says "Already up to date.": tell him he already has the newest version, then still do step 2 (it's quick
  and harmless).

## 2. Reinstall and check

Run these one at a time, waiting for each:

1. `npm ci`
2. `node scripts/get-scraper.mjs`
3. `node scripts/get-impeccable.mjs`
4. `npm run doctor`

Read the check-up by its exit code. 0: all good. 1: relay only the `✗` lines, one at a time, each with its fix
in plain words, and do the fix. A `✖` from any step: relay it with its next step and see
`docs/TROUBLESHOOTING.md`.

## 3. Say what changed

If `git pull` said "Already up to date.", skip this whole step: nothing changed, and the two commands below would
only show an older update.

Otherwise, run `git log --oneline ORIG_HEAD..HEAD` and sum the changes up in two or three plain sentences: what
he'll notice, not how it works.

Then run `git diff --name-only ORIG_HEAD HEAD`. If it lists `CLAUDE.md` or anything in `.claude/`, tell him to
restart Claude so the new version loads: type `/exit`, close the PowerShell window, open a new one (Start → type
PowerShell → Enter), and paste `cd "$HOME\local-site-kit"; claude`.
