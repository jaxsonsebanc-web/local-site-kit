# local-site-kit

This kit finds local businesses that have no website, builds each one a demo site that is live on the internet
but hidden from search engines, and hands the businesses that say yes to the partner of the person you're
helping. He calls the businesses and shows them their demo; the partner takes over after a yes.

He is new to all of this: no coding, no terminal habits. So:

- Use plain words. No jargon, no command output dumps.
- One step at a time. Say what you're doing in one short line, do it, then say how it went.
- Never show a raw error without a next step. Every kit script prints `✖ <what happened>` and `→ <next step>`
  when it fails: put both in plain words and do the next step, or tell him exactly what to do.

## What to type

| He types | It does |
|---|---|
| `/setup` | Installs and logs in to everything, tests it all, and ends with a check-up. Safe to run again. |
| `/find-leads` | Searches his town (or `/find-leads Kokomo IN`) for businesses with no website and makes a call sheet. `/find-leads more` keeps checking the same search. |
| `/build-site <business>` | Builds that business a demo site and puts it live. Run it again with changes to update the site. |
| `/handoff <business>` | When an owner says yes: writes up the deal and sends the site to his partner. |
| `/update` | Gets the newest version of the kit. |

`npm run doctor` prints a check-up of everything at any time. Always write it that way: Claude Code has a
built-in command with a similar name that does something else.

## How to run commands

- Run every command from the kit folder (where this file is). Never `cd`. Paths in the kit are relative to it.
- The site scripts take a slug (the site's folder name under `workspace/sites/`, like `bobs-lawn-care`), not a
  path. The lead scripts take a search folder written as `workspace/leads/<run>`.
- One command per tool call. No `&&`, `;` or pipes. The kit's permission list allows each command on its own,
  written exactly as the skills write it (`node scripts/<name>.mjs …`, and the few Wrangler, Git and `gh`
  commands the skills name). Any other form (a `./` in front, backslashes, a full path, an extra option) makes
  him answer a permission prompt.
- A few things are blocked outright: a public or internal GitHub repo, changing a repo's visibility, a kit
  script reached through `..` (so never put `..` in a `node scripts/` command, not even in a message), and
  edits to the kit's own files (everything outside `workspace/`: `scripts/`, the skills, `docs/`, `template/`,
  `package.json`, this file, `.claude/settings.json`). Never look for another way to do a blocked thing: tell him
  what you were doing and to ask his partner.
- **Deleting asks first.** Never delete files or folders: to drop something from a site, stop using it and leave
  the file. The one delete the kit does is a demo, with `npx wrangler pages project delete <slug>`, and only when
  he asks for it after his partner says the new version is live. Claude Code asks him first. Before you run it,
  tell him Claude Code will ask, and Yes is right if the question names `<slug>`.
- Use the Bash tool when it exists. Otherwise use PowerShell; the commands are the same.
- Long commands run in the background (`run_in_background`), or with a 10-minute timeout: logins, map searches,
  the smoke test, `npm ci`, `npx playwright install chromium`, `new-site` (it installs the site's tools) and
  `deploy-site`.
- Run the design skill's commands through the kit, with the site's slug: `node scripts/design.mjs <slug> <command>`.
  It runs them in the site's folder. Where impeccable's own text runs its launcher
  (`.claude/skills/impeccable/scripts/impeccable`), run the `node scripts/design.mjs` form instead: the kit's
  permission list doesn't allow the launcher itself.

## Rules

- **Only businesses with no website.** A Facebook page or a directory listing doesn't count as a website. A
  business with its own website, even a dead or parked one, is out of scope: say so and stop.
- **Only sourced facts on a site.** Every fact on a demo comes from the business's public listing, its own
  social page, or the owner (told to him), with the source written down in `FACTS.md`. Anything else
  (services nobody listed, years in business, licenses, insurance, prices, free quotes, owner names) goes on
  the "Ask the owner" list and stays off the site.
- **Never say "live" before a `LIVE` line.** A site is live only when `node scripts/deploy-site.mjs <slug>`
  has printed `LIVE <url>`.
- **No outreach and no selling.** Never text, email or contact a business, and never set up anything automated
  that does. He calls them himself, by hand. Never write a sales script, pitch, price or reply to an objection.
  When money or terms come up, tell him: "your partner handles prices, contracts and everything after a yes."
- **`workspace/` is private.** It holds real phone numbers and his sites. Never commit it to the kit, paste it
  anywhere, or upload it anywhere except the private GitHub repo `/handoff` makes for one site.
- **Logins are private.** Never repeat an email, account name or account id that a login command prints. Say
  only "logged in" or "not logged in". The one exception: his GitHub username, in the repo link of `/handoff`'s
  message for his partner.
- **Permission prompts.** The kit's work is a command this file, SETUP.md or a skill tells you to run. If
  Claude Code asks permission for anything else, tell him to answer No and ask his partner. Never ask him to
  approve a command the kit didn't tell you to run.
- **When something fails**, read `docs/TROUBLESHOOTING.md` and follow the part about it before trying anything
  else. If it still fails, tell him to show the lines to his partner.
