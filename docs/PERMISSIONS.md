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

**Files.** The kit starts Claude in a mode that accepts file edits: Claude can create and change files in the
kit's `workspace` folder without asking each time, and run simple file commands there (making folders, copying,
moving and renaming files). That's how it writes your call sheets and builds sites. Deleting a file or folder
always asks first.

**Commands.** These are the only commands the kit allows without a question, grouped by what they're for. Each
one is allowed only as written here. A few end in "followed by" something: a script's name, a site's name, or
your username.

The web:
- `WebSearch`: searches the web, to check whether a business already has a website.
- `WebFetch`: reads one public web page, like a business's Facebook page.

The kit itself:
- `npm ci`: installs the kit's packages, exactly the versions the kit lists.
- `npm run doctor`: the check-up.
- `node scripts/` followed by a script's name: runs one of the kit's own scripts (map search, call sheet,
  building, picking a site's look with the design skill, saving and putting a site live).

Building and showing sites:
- `npx wrangler login` and `npx wrangler whoami`: log in to your Cloudflare account with Cloudflare's tool, and
  check the login.
- `npx playwright install chromium`: installs the browser the kit uses to take screenshots of a site.

Getting the newest kit (`/update`):
- `git pull`: downloads the kit's newest version.
- `git log --oneline ORIG_HEAD..HEAD` and `git diff --name-only ORIG_HEAD HEAD`: list what the update
  changed. They change nothing.

GitHub:
- `gh auth login --hostname github.com --git-protocol https --web --skip-ssh-key`, `gh auth status` and
  `gh auth setup-git`: log in to GitHub, check the login, and let Git use it.
- `gh api user --jq .login`: reads your GitHub username, so `/handoff` can find your site on GitHub.
- `gh repo create` followed by a site's name, `--private`, and that site's folder under `workspace/sites/`:
  makes a new private place on GitHub for one sold site (`/handoff`).
- `gh repo view` followed by a site's name: checks whether that place already exists.
- `gh api -X PUT repos/` (then your username, the site, and `/collaborators/jaxsonsebanc-web`): invites your
  partner to that one site, so your partner can take it from there. Inviting any other username asks first:
  answer **Yes** only if that name is your partner's.

The kit's own scripts save each site's versions with Git and send a sold site to GitHub themselves, so those
Git commands aren't on this list.

Nothing on this list can delete a GitHub repository or files outside the kit folder.

**Asks first.** Two kinds of command always ask, even though the kit knows them:
- `npx wrangler pages project delete` followed by a site's name: removes that demo from your Cloudflare
  account. Answer **Yes** only when you asked Claude to delete that demo (after your partner says the new
  version is live) and the name in the question is that site's.
- deleting files or folders (`rm`, `rmdir`, `Remove-Item`, `del`): the kit never deletes files, so answer
  **No**.

**Blocked outright.** Some things are blocked, so Claude can't do them even if you or a web page asks: making a
public GitHub repo (or one anyone at a company can see), changing who can see a repo, running a "script" from
outside the kit's `scripts` folder, and changing the kit's own files (its scripts, skills, docs, template,
`package.json`, `CLAUDE.md` and `.claude/settings.json`; Claude edits only inside `workspace`). Your partner
changes those, and `/update` brings the changes to you.

## The questions during the first setup

Before the restart, Claude runs outside the kit folder, so the list above doesn't apply yet and any command may
ask. Claude tells you what each one does first. Start Claude the way README step 3 says
(`claude --permission-mode manual`), so it asks before each command. If Claude says a command was blocked
instead of asking, press Shift+Tab until the bottom of the window says *manual mode on*, then type **done**, and
Claude runs it again. Expect these, and answer **Yes** to exactly these:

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

- deleting files or folders (commands like `rm`, `del` or `Remove-Item`): the kit never does this;
- downloading and running something from the internet that the kit didn't name;
- running the design skill directly (a command starting `.claude/skills/impeccable/scripts/impeccable`): the
  kit runs it only through `node scripts/design.mjs`, in the site's own folder;
- sending a text, email or message to anyone;
- anything outside the kit folder, or anything you don't understand.

Saying No never breaks anything. Claude stops and waits, and your partner can tell you what's going on.
