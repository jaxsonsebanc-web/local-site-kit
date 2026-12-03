---
name: build-site
description: Builds a demo website for one business that has no website - checks it still has none, writes down only sourced facts, picks a design direction, builds, checks, screenshots, and puts it live (hidden from search engines). Use when he types /build-site <business>, or asks to change a demo he already built.
argument-hint: "<business name or phone> [what to change]"
---

# /build-site

What he typed after `/build-site`: `$ARGUMENTS`

Run every command from the kit folder, one per tool call, exactly as written here. `<slug>` is the site's
folder name. A site that already exists keeps its folder name (step 1 finds it). For a new site, make it from
the business name in lowercase letters, numbers and dashes, at most 58 characters
(`Bob's Lawn Care` → `bobs-lawn-care`). The site lives in `workspace/sites/<slug>/`.

## 1. Find the business

Run `node scripts/lead-info.mjs --find "<name or phone>"`.

- One match: it prints JSON with `candidate` (the call-sheet row; `candidate.id` is its id), `check` (the
  website check, or `null`), `runId` (its search folder under `workspace/leads/`), `raw` (everything the map
  listing had) and `stale`.
- Several matches: it lists them. Ask him which one, then run it again with that one's phone number.
- No match: tell him, and ask for the exact name or the phone number from his call sheet.

Then look for a site he already started for this business: a folder in `workspace/sites/` whose `site.json`
has its name or phone. If there is one, its folder name is `<slug>` from here on; never start a second site.

- Its slug has a row in `workspace/sites/index.csv`: the site has been live, so this is a **change round**. Go
  to step 10.
- No row: an **unfinished build**. Tell him in one line ("This one was started earlier; picking up where it
  stopped."), skip step 3, and carry on at the first of these that isn't done:
  1. `FACTS.md` is missing: step 4.
  2. `src/assets/photos/photos.json` is still `{}` while FACTS.md lists photos, or a photo's `alt` is empty:
     step 5.
  3. `DESIGN.md` is missing: step 6.
  4. A `data-starter` is still anywhere in `src/`: step 7.
  5. Otherwise: step 7's `check-site`, then on through steps 8 and 9.

  Do step 2 first, as for any build.

## 2. Make sure it still has no website

- `check.outcome` is `has_site`: stop. Tell him this business already has a website, so it's not one the kit
  builds for.
- `check.outcome` is `confirmed_no_site` and `stale` is `false`: go on.
- Otherwise (no check yet, `unsure`, or `stale` is `true`, meaning it was checked more than 14 days ago):
  check it again now, exactly as step 4 of `.claude/skills/find-leads/SKILL.md` says (WebSearch
  `"<name>" <town> <state>`, the same counting rule, the same three outcomes). Write the one result to
  `workspace/leads/<runId>/batch-recheck-<slug>.json` and save it with
  `node scripts/record-check.mjs workspace/leads/<runId> --batch workspace/leads/<runId>/batch-recheck-<slug>.json`.
  Build only if it came back `confirmed_no_site`. For `has_site`, stop as above. For `unsure`, tell him what
  you found and stop.

## 3. Make the site folder

Only for a new site (step 1 found no folder). Run `node scripts/new-site.mjs <slug> --lead <id>` with `<id>` =
`candidate.id`. It copies the template, fills `site.json` with the name, trade, phone, town, address, rating
and review count, and installs the site's tools (a minute or two). Read `workspace/sites/<slug>/SITE-NOTES.md`
once: it says where everything lives.

## 4. Write down the facts

Write `workspace/sites/<slug>/FACTS.md`. Sources: the `raw` listing from step 1 (category, address, hours,
rating, review count, review texts, about, descriptions, images; its `link` is the Google Maps listing), plus
the business's social page (`candidate.website`) if WebFetch can open it.

It has three sections:

- **Sourced facts.** One line per fact, each with the link it came from.
- **Photos.** One line per photo with where it came from, then this line:
  "Photos are from the public Google listing; owner must approve or replace before launch."
- **Ask the owner.** Everything a site would want but no source states: services nobody listed, years in
  business, licenses, insurance, prices, free quotes, owner names, a logo, anything else. This list stays off
  the demo, and his partner needs it after a yes.

**Only sourced facts go on the site.** Fill the rest of `site.json` from the Sourced facts only: `serviceArea`,
`hours`, `services` (only services a source names), `description`, and `reviews`.

Reviews are real text from the listing only (`raw.user_reviews`: `Name` and `Description`), never written
or reworded by you. Each is
`{"text": "...", "author": "Maria G."}`: the reviewer's first name and last initial. To shorten one, cut it
and mark the cut with `…`; change nothing else.

## 5. Photos

Run `node scripts/get-photos.mjs <slug> "<photo address>" "<photo address>"` with the `image` address of each
entry in `raw.images` except one whose `title` is "Street View & 360°" (a street photo, not the business's own),
and photos from the business's social page, if WebFetch reached it. It skips any photo under 300 px wide and
says so: that's expected, leave it out. Then open `workspace/sites/<slug>/src/assets/photos/photos.json` and
fill every photo's `alt` with what it shows.

No usable photos? The design works on type and color alone. Never use AI-made or stock images posing as
the business's work.

## 6. Pick a direction

Use the impeccable skill (`.claude/skills/impeccable/SKILL.md`) with the site folder as its project, in the
short form below. It condenses impeccable's new-work flow: where impeccable's own text and this step differ,
this step wins.

Run every impeccable command through the kit, never through its launcher directly:
`node scripts/design.mjs <slug> <command and its options>`. It runs the command with the site folder as its
working folder, so the command finds the site's PRODUCT.md and writes into the site. Wherever impeccable's text
runs its launcher (`.claude/skills/impeccable/scripts/impeccable`) with a command, run
`node scripts/design.mjs <slug> <command>` instead, with paths relative to the site folder (like
`src/pages/index.astro`). The kit's permission list doesn't allow the launcher itself.

1. Write `workspace/sites/<slug>/PRODUCT.md`, short, from FACTS.md: who the business is, who its customers
   are, and that this is a demo to show the owner. Don't interview him: this replaces impeccable's init.
   Don't ask him impeccable's product questions either (its new-work step 2, "Ask what will change the
   work"): FACTS.md and PRODUCT.md answer them. Don't send him a confirmation question either (that step says
   to keep one): FACTS.md settles the facts, so go straight on.
2. Run `node scripts/design.mjs <slug> context` and read what it prints.
3. Read every earlier `workspace/sites/*/DESIGN.md`. This demo must look clearly different from all of them.
4. Before the roll, make your own directions, as impeccable's `reference/new-work-world.md` steps 1 to 3 ask:
   name the rut, list seven candidates from the customers' world ordered by resonance, and turn each into a
   complete direction. Write them, numbered in that order, in `workspace/sites/<slug>/.impeccable/directions.md`.
5. Roll the direction: `node scripts/design.mjs <slug> concept-seed --scope direction --mode persuade`. Never
   skip it: the roll is what keeps his demos from all looking alike. Its `ASSIGNED INDEX` is a number in the
   list you wrote in 4: that direction is the assigned one. Weigh the challengers it deals as it says
   (new-work-world step 4). Its PRESENTATION block (the decision page, `serve-question`) doesn't apply here:
   the next item takes its place.
6. Offer him 3 directions in chat, one line each (like "Workshop: dark steel, bold condensed type, fast scroll
   reveals"): the assigned one first, then two more from the roll. He can say "you pick": that takes the
   assigned one.
7. Write the direction contract yourself: put its text in `workspace/sites/<slug>/.impeccable/brief.md`, then
   run `node scripts/design.mjs <slug> surface-brief write src/pages/index.astro .impeccable/brief.md`.
8. Write `workspace/sites/<slug>/DESIGN.md` yourself: the chosen direction's colours (as tokens), type,
   composition, motion and rules. This DESIGN.md is the one. Never ask him impeccable's refresh, overwrite
   or merge question (its new-work step 7 asks it when a DESIGN.md already exists). On a re-run, update
   DESIGN.md yourself only when the direction changed, and run no documenter.

What this short form leaves out, and why: impeccable's decision page (`serve-question`), comps and image
generation, and its finish-reviewer and documenter subagents. They need him at a browser page, or they spend
his Pro usage. The 3 lines in chat, and the contract and DESIGN.md you write, take their place. Of the checks
in impeccable's new-work step 7 ("Inspect and finish"), `detect` and `first-viewport` are optional, and
`first-viewport` needs a running page, so skip it. The checks that must pass are the kit's own: `check-site`
in step 7 below and `screenshot` in step 8.

Impeccable's output can end with a sentence to show him about "setup issues" and `/impeccable doctor`, or with
advice to turn on its design hook. Don't show him either one, and don't act on them.

### Taste rules

These apply to every demo:
- Dense, confident and alive, with real motion.
- No "one object in a void", no repeated section formula, no generic gradients, no emoji icons.
- Each new demo differs visibly from the earlier ones (compare their DESIGN.md files).

## 7. Build

Restyle the starter sections in `workspace/sites/<slug>/src/components/sections/` and
`workspace/sites/<slug>/src/styles/global.css` to the direction. Replace or remove sections freely (to remove one,
take it off the page and leave its file; never delete files), add only what the facts can fill, and keep it one
long page unless the facts fill more. Every fact on the page comes from `site.json`. Remove every `data-starter`
attribute as you finish each section.

Then run `node scripts/check-site.mjs <slug>`. Fix everything it lists and run it again until it ends with
`✓ All checks passed (demo mode)`.

## 8. Look at it

1. Run `node scripts/screenshot.mjs <slug>`. Open both pictures it saves (1440 wide and 390 wide) and look at
   them closely. Fix what's off, then run `check-site` and `screenshot` again.
2. Do a polish pass with the impeccable skill (its `polish` command) on the site folder, running any
   impeccable command it names through `node scripts/design.mjs <slug>`. Then run
   `node scripts/check-site.mjs <slug>` again.
3. Run `node scripts/screenshot.mjs <slug> --open` to show him the pictures.

## 9. Put it live

1. Run `node scripts/deploy-site.mjs <slug>`.
2. Only when it prints `LIVE <url>`, tell him "It's live: <url>". Before that line, never say live. On a `✖`
   line, relay it with its next step.
3. Save it: `node scripts/save-site.mjs <slug> "First demo"`.

Tell him he can show the owner the link. When an owner says yes, his next step is `/handoff <business>`.

## 10. Change rounds

When he asks for changes to a site that exists:

1. Make the edits in `workspace/sites/<slug>/`. The fact rule still holds. Something the owner told him
   counts as sourced: add it to FACTS.md as "Told by the owner on <date>", and take it off Ask the owner.
2. `node scripts/check-site.mjs <slug>` until it passes.
3. `node scripts/screenshot.mjs <slug>` and look at both pictures.
4. `node scripts/deploy-site.mjs <slug>`, and say live only after its `LIVE` line.
5. `node scripts/save-site.mjs <slug> "<what changed, in a few words>"`.
