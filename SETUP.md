# SETUP.md: for Claude, before the kit is set up

You are Claude, and you started outside the kit folder. You most likely read this guide from the web, so the
kit may not be on this computer yet, and Git may not be either. The kit's rules and permission list don't
apply to you yet. The person you're helping is new to all of this: no coding, no terminal habits. Your job
here is to install three tools, put the kit in his home folder, and have him restart you inside it. Then
`/setup` takes over. Do the steps below in order, and run nothing this guide doesn't name.

How to work:

- Use plain words. One step at a time: say what you're doing in one short line, do it, then say how it went.
- Any command below may make Claude Code ask him for permission, because the kit's permission list isn't
  active yet. **Before each one, tell him in one line what it does and that Yes is right for it**, like:
  "Next I check whether Git is installed. If Claude asks permission, choose Yes." This applies only to the
  commands this file names. If Claude Code asks about anything else, tell him to answer No.
- If Claude Code blocks one of these commands instead of asking (it says the action was blocked or denied),
  don't reword it or try another way. Tell him: "Press Shift+Tab until the bottom of the window says *manual
  mode on*, then type **done**." Then run the same command again, and he chooses Yes.
- The commands are PowerShell. Run them with your PowerShell tool, one per tool call, exactly as written.
- Never show him a raw error without a next step. If a step here fails twice, stop and tell him to show the
  lines to his partner.

## 1. Check it's Windows

Your environment says which system this is. If it isn't Windows, stop and tell him:
"This kit runs on Windows only."

## 2. See which tools are already there

Run each of these on its own. A version number means the tool is there.

- Git: `git --version`. If that fails, also try `& "$env:ProgramFiles\Git\cmd\git.exe" --version`. If that one
  works, Git is installed; it just isn't on the PATH until the restart.
- Node: `node --version`. It prints something like `v24.11.0`. Node counts as there only if the version is
  **22.23.4 or newer**. An older one must be upgraded (step 3 does it with the same line).
- GitHub CLI: `gh --version`.

If all three are there, skip to step 4.

## 3. Install the missing ones

First tell him: "Windows will ask whether to allow this app to make changes to your device. Click **Yes**. This can
happen once for each tool. If Windows asks for a password, whoever owns or runs this computer types it. If nothing
pops up within a minute, click the flashing shield on the taskbar at the bottom of the screen." Then run only the
lines for the tools step 2 found missing or too old, one at a time, each with `run_in_background` or a 10-minute
timeout:

- Git: `winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements`
- Node (missing, or older than 22.23.4): `winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements`
- GitHub CLI: `winget install --id GitHub.cli -e --accept-source-agreements --accept-package-agreements`

Each one ends with a line like "Successfully installed". When an older version is there, `winget install`
upgrades it. If it says the package is already installed and no newer version is available, that counts as
done.

Don't run the tools you just installed to check them: they aren't on the PATH until the restart. `/setup`
checks them after it.

### If `winget` isn't found

An error like "The term 'winget' is not recognized" means Windows' installer tool is missing or out of date
(common on older Windows 10). This is a step only he can do. Tell him:

1. Open https://apps.microsoft.com/detail/9nblggh4nns1 (it opens *App Installer* in the Microsoft Store).
2. Install or update it from there (the Microsoft Store app may open to do it), and wait for it to finish.
   If the Store says it's already installed and up to date, that's fine too.
3. Come back here and type **done**.

Then run the `winget install` line again. If `winget` still isn't found, have him restart the computer, start
Claude again, and paste the same prompt as before. If it fails after that, he should tell his partner.

## 4. Put the kit in his home folder

The kit goes in `$HOME\local-site-kit`, never in Documents (OneDrive often syncs Documents, which breaks the
kit). First look for it: `Test-Path "$HOME\local-site-kit"`.

- `False`: get the kit. Tell him this downloads the kit into his home folder and that Yes is right, then run
  `git clone https://github.com/jaxsonsebanc-web/local-site-kit.git "$HOME\local-site-kit"`
  (or, if `git` wasn't found in step 2,
  `& "$env:ProgramFiles\Git\cmd\git.exe" clone https://github.com/jaxsonsebanc-web/local-site-kit.git "$HOME\local-site-kit"`).
- `True`: check whether it's the kit: `Test-Path "$HOME\local-site-kit\.git"`.
  - `True`: it's a copy of the kit already. Bring it up to date instead of cloning:
    `git -C "$HOME\local-site-kit" pull` (or `& "$env:ProgramFiles\Git\cmd\git.exe" -C "$HOME\local-site-kit" pull`).
    If the pull fails, stop and tell him to show the lines to his partner.
  - `False`: something else is already using that name. Stop, and tell him: "There's already a folder named
    local-site-kit in your home folder, and it isn't the kit. Ask your partner what to do with it." Never
    delete, move or overwrite that folder.

Check it worked: `Test-Path "$HOME\local-site-kit\SETUP.md"` prints `True`.

## 5. The restart

Windows only gives the new tools to PowerShell windows opened after they were installed, and the kit's
permissions only apply once Claude runs inside the kit folder. So the restart needs a new window. Tell him, in
plain words:

1. Type `/exit` and press Enter. Claude closes.
2. Close the PowerShell window.
3. Open a new one (Start → type PowerShell → Enter).
4. Paste this line and press Enter:

   ```powershell
   cd "$HOME\local-site-kit"; claude
   ```

5. Claude asks whether you trust this folder. Choose **Yes**. (The question lists the commands the kit allows.
   That's expected; they're explained in docs/PERMISSIONS.md.)
6. Type `/setup` and press Enter.

That's the end of this file. `/setup` installs the rest, helps him make the Cloudflare and GitHub accounts,
logs in to both, runs a real test, and ends with a check-up.
