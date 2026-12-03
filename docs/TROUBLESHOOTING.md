# Troubleshooting

When something in the kit fails, it prints a `✖` line (what happened) and a `→` line (the next step). Do the
`→` step first. If it fails again, find its part below.

Each part says what you'll see, the fix, and when to tell your partner. Telling your partner means: copy the
`✖` and `→` lines (and anything else the part names) and send them to your partner.

For Claude: run the commands written inline here as they are, one per tool call, from the kit folder. Lines in
code blocks (grey boxes) are for him to paste into his own PowerShell window, never for you to run.

## Map search

**What you'll see** (from `/find-leads`):

- `✖ The map search stopped with an error (details in workspace/leads/<run>/scrape.log).`
- `✖ The map search found nothing.` with `→ Check your internet, then run /find-leads again.`
- `✖ The map search could not be started.`
- `✖ The map scraper is not installed yet.`

**The fix:**

1. Check the internet works: open any web page in your browser.
2. "Not installed yet" or "could not be started": Claude runs `node scripts/get-scraper.mjs`, which downloads
   the map search tool again and checks it. Then `npm run doctor`: its `Map scraper` line should be `✓`.
3. If the map scraper is "not installed" again soon after `get-scraper` fixed it, Windows Security may be
   removing it. Tell your partner.
4. "Found nothing": check the town in your settings is spelled right, as `Town, ST` (like `Delphi, IN`).
   Claude can show you `workspace/config.json`, and fix a wrong town with
   `node scripts/save-config.mjs --home "<Town, ST>"`. Or search another town: `/find-leads Kokomo IN`.
5. "Stopped with an error": Claude reads the last lines of the `scrape.log` file it names, to see why, and
   tells you in plain words.
6. Run `/find-leads` again.

**Tell your partner** when it fails twice after these steps. Send the `✖` lines, and the `scrape.log` file if
there is one.

## Cloudflare login

**What you'll see:**

- `npm run doctor` shows `✗ Cloudflare login`.
- Putting a site live or the setup test prints `✖ Cloudflare isn't logged in on this computer.` with
  `→ Run /setup again to log in.`
- During `/setup`, the Cloudflare login never finishes, or no browser tab opens.

**The fix:**

1. Type `/setup`. It skips everything already done and redoes the Cloudflare login. Claude runs
   `npx wrangler login`; a browser tab asks you to let Wrangler use your Cloudflare account. Allow it.
2. Check you verified your email with Cloudflare: look in your inbox for Cloudflare's email and click its link.
3. If the browser tab never shows up, or Claude still says not logged in after 3 minutes: open a second
   PowerShell window (Start → type PowerShell → Enter), paste this line, and finish the login in the browser
   tab it opens. Then close that window and tell Claude **done**.

   ```powershell
   cd "$HOME\local-site-kit"; npx.cmd wrangler login
   ```

4. Claude checks with `npx wrangler whoami`: it should say "You are logged in". (Claude never repeats the email
   or account details it shows.)

**Tell your partner** when it still says not logged in after the second-window login.

## GitHub login

**What you'll see:**

- `npm run doctor` shows `✗ GitHub login` or `✗ Git name for commits`.
- `✖ GitHub isn't logged in on this computer.` with `→ Run /setup again to log in.`
- `/handoff` can't make the site's GitHub repo or invite your partner, because of a login problem.

**The fix:**

1. Type `/setup`. It redoes the GitHub login: Claude runs
   `gh auth login --hostname github.com --git-protocol https --web --skip-ssh-key` and shows you a short code.
   Open https://github.com/login/device, type the code, and approve it. The code only works for a few minutes;
   if it has run out, Claude starts again for a new one.
2. If that doesn't finish: open a second PowerShell window (Start → type PowerShell → Enter), paste this line,
   and follow what it says. Then close that window and tell Claude **done**.

   ```powershell
   gh auth login --hostname github.com --git-protocol https --web --skip-ssh-key
   ```

   If it asks *Authenticate Git with your GitHub credentials?*, type Y and press Enter. When it shows a code like
   `ABCD-1234`, copy it, press Enter to open the browser, paste the code, then click **Continue** and
   **Authorize**.
3. Claude then runs `gh auth status`, `gh auth setup-git` and `node scripts/git-identity.mjs`, one at a time.
   The last one prints a `✓` line when everything is right.
4. If the window says `gh` is not recognized, see [Command not found](#command-not-found).

**Tell your partner** when `gh auth status` still fails after the second-window login.

## npm errors

**What you'll see:**

- Lines starting "npm error" or "npm ERR!" while the kit installs its packages.
- `npm run doctor` shows `✗ Kit packages`.
- In your own PowerShell window: `cannot be loaded because running scripts is disabled on this system`.

**The fix:**

- **"Running scripts is disabled on this system"** happens only in your own PowerShell window, which refuses to
  run `npm` and `npx` by their short names. Add `.cmd` to the name and run the same line again: `npm.cmd`
  instead of `npm`, `npx.cmd` instead of `npx`. For example:

  ```powershell
  cd "$HOME\local-site-kit"; npx.cmd wrangler login
  ```

  Don't change any Windows security setting to get around it. Claude's own commands aren't affected.
- **Installing the kit's packages:** Claude runs `npm ci`. It installs exactly the versions the kit lists and
  changes no kit file. Never use **npm install** for the kit itself: it rewrites the kit's list of versions
  (`package-lock.json`), and then the next `/update` can't download the new version. If you run it yourself, in
  your own window it's:

  ```powershell
  cd "$HOME\local-site-kit"; npm.cmd ci
  ```

- **An error that says a file is busy or locked** (`EBUSY`, `EPERM`): close any other window that has the kit
  folder open (File Explorer, an editor, a second Claude), then run `npm ci` again.
- **Other errors:** check the internet works, then run `npm ci` again. Then `npm run doctor`. If its Node
  line is `✗`, see [Command not found](#command-not-found). If its `Kit folder location` line warns about
  OneDrive, don't move or delete the kit folder yourself (it holds your call sheets and sites): tell your
  partner, who can move it safely.

**Tell your partner** when `npm ci` fails twice with the same error. Send the lines that start with "npm error"
or "npm ERR!".

## Command not found

**What you'll see:**

- `'git' is not recognized as an internal or external command`, or `The term 'node' is not recognized as the
  name of a cmdlet`, or `command not found`, for `git`, `node`, `npm`, `npx`, `gh` or `claude`.
- `npm run doctor` shows `✗` on its `Node 22.23.4 or newer`, `Git` or `GitHub CLI` line.

**The fix:**

1. **Just installed it?** Windows only gives a new tool to PowerShell windows opened after the install, so
   restarting Claude in the same window doesn't help. Type `/exit`, close the PowerShell window, open a new one
   (Start → type PowerShell → Enter), and paste this line:

   ```powershell
   cd "$HOME\local-site-kit"; claude
   ```

   Still not found? Restart the computer and try once more.
2. **`claude` itself not found**, right after installing Claude Code: close the PowerShell window and open a
   new one. Then type `claude` again. Still not recognized? Paste these two lines, one at a time, then close the
   window and open a new one:

   ```powershell
   $currentPath = [Environment]::GetEnvironmentVariable('PATH', 'User')
   [Environment]::SetEnvironmentVariable('PATH', "$currentPath;$env:USERPROFILE\.local\bin", 'User')
   ```
3. **Never installed, or still missing after a restart:** Claude reads SETUP.md and does its install step for
   the missing tool (Git, Node or the GitHub CLI), then you restart in a new window as in step 1, and type
   `/setup`.
4. **Node is there but too old** (the doctor line names the version it needs): SETUP.md's install step
   upgrades it.

**Tell your partner** when a tool is still not found after a computer restart.

## Usage limits

**What you'll see:** Claude says you've reached your usage limit, and when it resets.

Your Claude Pro plan has usage limits: one that resets every five hours, and a weekly one. Claude and Claude
Code share them. The kit is built to fit inside them: one `/find-leads` run stops once it has found 25
businesses with no website. Claude's help page explains the limits:
https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-or-max-plan

**The fix:** wait until the time Claude shows, then go on. Nothing is lost: the kit saves its work as it goes.

- In the middle of a lead search? Type `/find-leads more`. It picks up the same search where it stopped and
  keeps every check already done.
- In the middle of a site build? Type `/build-site` with the same business. It finds the site it started and
  picks up where it stopped.

**Tell your partner** if you hit the limit so often that the kit gets hard to use.

## S mode

**What you'll see:** Windows won't open PowerShell, or says it only allows apps from the Microsoft Store.

Your computer is in *S mode*, which only runs apps from the Microsoft Store, so PowerShell and Claude Code can't
run. Switching out of S mode is free, but you can't switch back. It's the computer owner's call: if someone else
owns it, ask them first. Microsoft's steps:
https://support.microsoft.com/en-us/windows/experience/platform-variants/switching-out-of-s-mode-in-windows
(on Windows 11 it starts at Settings → System → Activation).

**Tell your partner** if you get stuck.

## School or work computers

A computer from a school or a job usually blocks installing these tools, and its owner may not allow it. Use a
computer you or your family own.
