---
name: handoff
description: Hands a won business to his partner - asks what the owner agreed to, writes HANDOFF.md, puts the site in a private GitHub repo, and adds the partner to it. Use when he types /handoff <business>, or says an owner said yes or wants to talk money.
argument-hint: "<business name or phone>"
---

# /handoff

What he typed after `/handoff`: `$ARGUMENTS`

Use this when an owner says yes or wants to talk money. From here on, his partner handles prices, contracts
and everything after a yes: never suggest a price or terms yourself.

Run every command from the kit folder, one per tool call, exactly as written here.

## 0. Find the site

Find the business's folder in `workspace/sites/` (its `site.json` has the name and phone). That folder name is
`<slug>`. If there's no folder, he hasn't built a demo for it yet: tell him to run `/build-site <business>`
first, and stop.

Get the demo address from the row for `<slug>` in `workspace/sites/index.csv` (the `url` column). If there's no
row, the site was never put live: tell him to run `/build-site <business>` first, and stop.

## 1. Ask him

Ask these four in one message:
1. What's the owner's name, and their best phone number or email?
2. What did they say yes to?
3. Did they ask for any changes?
4. Did you promise them anything (a date, a change, anything else)?

## 2. Write HANDOFF.md

Write `workspace/sites/<slug>/HANDOFF.md` for his partner, with these sections:

1. **The business and the contact**: the business name, phone and address from `site.json`; the owner's name
   and best contact; what they said yes to; anything he promised.
2. **Demo**: the demo address.
3. **Ask the owner**: copied from `FACTS.md`.
4. **Photos**: the photo status from `FACTS.md` (where each came from; the owner must approve or replace them
   before launch).
5. **Requested changes**: what the owner asked for, or "None yet".

Then a last section, **Delete the demo project once your partner says his version is live**, addressed to him:

> When your partner tells you his version of the site is live, delete your demo. Open PowerShell
> (Start → type PowerShell → Enter) and paste:
>
> `cd "$HOME\local-site-kit"; npx.cmd wrangler pages project delete <slug>`
>
> When it asks if you're sure you want to delete it, type y and press Enter.
>
> Or ask Claude in the kit folder to run `npx wrangler pages project delete <slug>`.

(Write the real slug in place of `<slug>` in both commands.)

## 3. Save it

Run `node scripts/save-site.mjs <slug> "Handoff notes"`.

## 4. Send it to GitHub

1. Get his GitHub login: `gh api user --jq .login`. Call it `<login>`.
2. Check whether the repo exists: `gh repo view <login>/<slug>-site`.
   - It fails (no such repo): run `gh repo create <slug>-site --private --source workspace/sites/<slug> --push`.
     This makes a private repo and sends the site to it.
   - It works (made by an earlier handoff): run `node scripts/save-site.mjs <slug> "Handoff notes" --push`.
3. Verify: the command ends without an error. If `save-site` prints "! This site has no GitHub copy yet",
   tell him to show that line to his partner.

The private repo is the only place `workspace/` files ever go. Never make it public.

## 5. Add his partner

Get the partner's GitHub username from `partnerGithub` in `workspace/config.json`. If it's empty, ask him for
it and save it with `node scripts/save-config.mjs --partner <github-user>`.

Run `gh api -X PUT repos/<login>/<slug>-site/collaborators/<partner>`. This sends his partner an invite to the
repo. Claude Code asks him first unless the partner's username is `jaxsonsebanc-web`. Before you run it, tell him
Claude Code may ask permission for this invite, and Yes is right if the question names his partner's username.
Don't repeat the command's output to him.

## 6. The message for his partner

Write a short message he can copy and send his partner himself (you never send it), like:

> New site ready to take over: <business name>.
> Repo: https://github.com/<login>/<slug>-site (I've invited you)
> Demo: <demo address>
> Owner: <owner name>, <best phone or email>
> They said yes to: <what they said yes to>
> Everything else is in HANDOFF.md.

Tell him that's it: his partner takes it from here. Then tell him: "When your partner says the new version is
live, type: delete the demo for <business name>." When he does, run `npx wrangler pages project delete <slug>`.
Before you run it, tell him Claude Code will ask, and Yes is right if the question names `<slug>`.
