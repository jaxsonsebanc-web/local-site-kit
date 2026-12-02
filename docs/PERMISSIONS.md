# What Claude's permission questions mean

Claude Code asks before it does anything that could change your computer. This page explains the questions
you'll see, what the kit lets Claude do without asking, and the one rule for everything else.

**The rule:** the kit's work is a command that the kit's own instructions (CLAUDE.md, SETUP.md or one of the
kit's skills) tell Claude to run. If Claude asks permission for something outside the kit's work, answer
**No** and ask your partner.

## "Do you trust the files in this folder?"

The first time Claude Code starts in a folder, it asks whether you trust that folder. In the kit folder,
choose **Yes**. Until you do, the kit's list of allowed commands (below) doesn't count, and Claude asks about
every command. The question also lists the commands the kit folder allows.

During the first setup, Claude starts in your home folder, and it may ask the same question there. Yes is
right there too. Claude only remembers that answer for one session, so it can ask again next time you start
it in your home folder. That's normal.

## The permission question

When Claude wants to run a command that isn't on the kit's list, it shows the command and asks whether to go
ahead. The choices are:

- **Yes**: run it this once. This is the right answer for the kit's work.
- **Yes, and don't ask again for:** (followed by the command): run it, and never ask about commands like it
  again in this folder. Don't pick this one: answering once is safer.
- **Yes, and switch to auto mode** (not always shown): lets Claude run commands without asking. Don't pick
  this one either.
- **No**: don't run it. Pressing Esc does the same.

If you picked "don't ask again" by mistake, it's saved on this computer only, in a file named
`settings.local.json`. Your partner can remove it.

## What Claude may do without asking

**Files.** The kit starts Claude in a mode that accepts file edits: Claude can create and change files inside
the kit folder without asking each time, and run simple file commands there (making folders, copying and
moving files). That's how it writes your call sheets and builds sites.

**Commands.** These are the only commands the kit allows without a question, grouped by what they're for. A
`*` in the kit's list means "followed by anything", so `npm run` covers `npm run doctor`.

The web:
- `WebSearch`: searches the web, to check whether a business already has a website.
- `WebFetch`: reads one public web page, like a business's Facebook page.

The kit itself:
- `npm ci`: installs the kit's packages, exactly the versions the kit lists.
- `npm run`: runs one of the kit's named tasks, like `npm run doctor` (the check-up).
- `node scripts/`: runs one of the kit's own scripts (map search, call sheet, building and deploying a site).
- `node --version`: shows which version of Node is installed.

Building and showing sites:
- `npx wrangler`: Cloudflare's tool. Logs in to your Cloudflare account and puts demo sites live.
- `npx astro`: the website builder each demo site is made with.
- `npx playwright`: installs the browser the kit uses to take screenshots of a site.
- `.claude/skills/impeccable/scripts/impeccable`: the design skill that picks a site's look.

Saving work with Git (the tool that keeps versions of files):
- `git status`, `git log` and `git diff`: look at what changed. They change nothing.
- `git add` and `git commit`: save a version of a site.
- `git init`: starts the version history of a new site.
- `git clone` and `git pull`: download the kit, and get its newest version (`/update`).
- `git push`: sends a finished site to GitHub.
- `git --version`: shows which version of Git is installed.

GitHub:
- `gh --version`: shows which version of the GitHub tool is installed.
- `gh auth login`, `gh auth status` and `gh auth setup-git`: log in to GitHub, check the login, and let Git use
  it.
- `gh api user`: reads your GitHub username, so the kit can sign a site's saved versions and find your sites
  on GitHub.
- `gh repo create`: makes a new private place on GitHub for one sold site (`/handoff`).
- `gh repo view`: checks whether that place already exists.
- `gh api -X PUT repos/` (then your username, the site, and `/collaborators/` with your partner's username):
  invites your partner to that one site, so your partner can take it from there.

Nothing on this list can delete a GitHub repository or files outside the kit folder. (Cloudflare's tool can
remove a demo site from your Cloudflare account; the kit only does that to its own practice site in the
setup test.)

## The questions during the first setup

Before the restart, Claude runs outside the kit folder, so the list above doesn't apply yet and any command
may ask. Claude tells you what each one does first. Expect these, and answer **Yes** to exactly these:

- reading the kit's setup guide from the web, right after you paste the first prompt: a line starting
  `irm https://raw.githubusercontent.com/`;
- checking which tools are installed: `git --version`, `node --version`, `gh --version`, and possibly the same
  Git check with a long path starting with `&`;
- installing the missing tools: `winget install` lines for Git, Node and the GitHub CLI. Each one can also
  bring up Windows' own question about letting an app make changes to your device. Yes to that as well;
- checking for the kit folder: `Test-Path` lines;
- getting the kit: `git clone` (or `git pull` if the kit is already there), possibly with the same long Git
  path in front.

After the restart, Claude asks whether you trust the kit folder. Yes. From then on, the kit's list applies.

## When to say No

Answer **No** and ask your partner when Claude asks about anything else, for example:

- deleting files or folders (commands like `rm`, `del` or `Remove-Item`);
- downloading and running something from the internet that the kit didn't name;
- sending a text, email or message to anyone;
- anything outside the kit folder, or anything you don't understand.

Saying No never breaks anything. Claude stops and waits, and your partner can tell you what's going on.
