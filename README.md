# local-site-kit

For a computer with **Windows 10 or 11**. Four steps, then Claude does the rest.

## 1. Get Claude Pro

Claude Code needs a paid Claude plan; the free plan doesn't include it. Pick **Pro** on the plans page:
https://claude.com/pricing (check the page for the current price). Step-by-step help is in
[docs/ACCOUNTS.md](docs/ACCOUNTS.md).

## 2. Install Claude Code

1. Click **Start**, type *PowerShell*, and press Enter. If a list shows, pick **Windows PowerShell**, not one
   that says *ISE* or *(x86)*. A window with a blinking cursor opens.
2. Copy this line, paste it into the window (right-click, or Ctrl+V), and press Enter:

   ```powershell
   irm https://claude.ai/install.ps1 | iex
   ```

3. When it's done, close the window and open PowerShell again the same way.

Never used a window like this? The official terminal guide walks through it:
https://code.claude.com/docs/en/terminal-guide#windows

If Windows won't open PowerShell, or says it only allows apps from the Microsoft Store, see
[S mode](docs/TROUBLESHOOTING.md#s-mode).

## 3. Start Claude and log in

Paste this and press Enter:

```powershell
claude --permission-mode manual
```

The `--permission-mode manual` part makes Claude ask you before each command during setup, so you see every
step. Answer its first questions, and when it asks how to log in, choose your Claude account (the one with Pro).
A browser window opens: log in there, then come back to PowerShell. If Claude asks whether you trust this
folder, choose Yes.

If PowerShell says `claude` is not recognized, paste these two lines, one at a time, pressing Enter after each:

```powershell
$currentPath = [Environment]::GetEnvironmentVariable('PATH', 'User')
[Environment]::SetEnvironmentVariable('PATH', "$currentPath;$env:USERPROFILE\.local\bin", 'User')
```

Then close the window, open PowerShell again, and paste the `claude --permission-mode manual` line again.

## 4. Paste one prompt

Paste this into Claude and press Enter:

```text
Set me up with the website kit at https://github.com/jaxsonsebanc-web/local-site-kit. Before you install or download anything, read its setup guide word for word by running this with your PowerShell tool: irm https://raw.githubusercontent.com/jaxsonsebanc-web/local-site-kit/main/SETUP.md — then follow that guide exactly.
```

Claude first asks permission to run a command that reads the kit's setup guide (it starts with `irm`). Choose
**Yes**. From there, Claude tells you what each of its questions is for, installs what's missing, puts the kit
in your home folder, and tells you how to restart it inside the kit folder. After the restart, type `/setup`.

## What the kit does

- `/find-leads` searches the map around your town for local businesses that have no website, and makes you a
  call sheet.
- `/build-site <business>` builds that business a demo website and puts it live, hidden from search engines,
  so you can show the owner on a call.
- `/handoff <business>` sends a site to your partner when an owner says yes. Your partner handles prices,
  contracts and everything after a yes.

## More help

- [docs/ACCOUNTS.md](docs/ACCOUNTS.md): the three accounts you need and how to make them.
- [docs/PERMISSIONS.md](docs/PERMISSIONS.md): what Claude's "allow this?" questions mean, and when to say No.
- [docs/CALLING-RULES.md](docs/CALLING-RULES.md): when and how you may call a business. Read it before your
  first call.
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md): what to do when something fails.
