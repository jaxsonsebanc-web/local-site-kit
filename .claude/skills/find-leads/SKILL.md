---
name: find-leads
description: Finds local businesses with no website - searches Google Maps in his town and nearby towns, checks each candidate on the web, and writes a call sheet he opens in Excel. Use when he types /find-leads, /find-leads <town> <state>, or /find-leads more (keep checking the latest search).
argument-hint: "[town state | more]"
---

# /find-leads

What he typed after `/find-leads`: `$ARGUMENTS`

Run every command from the kit folder, one per tool call, exactly as written here. `<run>` below is the search's
folder name under `workspace/leads/`, like `2026-12-01-delphi`.

## 1. Choose the places

- **`more`**: keep checking the latest search. The latest search is the folder under `workspace/leads/` whose
  `run.json` has `"status": "done"` and the newest `createdAt`. Read those `run.json` files to find it. If that
  folder has no `candidates.csv`, its search was never filtered: do step 3 on it first, then step 4. Otherwise
  skip to step 4. Number new batch files after the ones already in that folder.
- **Nothing**: search his home town from `workspace/config.json`. If it has no `homeTown`, tell him to run
  `/setup` first and stop.
- **A town and state** (like `Kokomo IN`): search that town instead.

Then offer nearby towns, because small towns around his own turn up more small shops. Use the `nearbyTowns`
in `workspace/config.json`, or suggest 3–8 towns within about 20 minutes of the town. Ask him in one line:
"I'll also search Flora, Camden and Burlington. OK, or change them?" Use at most 8.

## 2. Search the map

Run `node scripts/scrape.mjs --town "<Town, ST>" --nearby "<Town, ST>; <Town, ST>"` with `run_in_background`.
It searches about 25 kinds of trades that often have no website (lawn care, tree service, cleaning, barbers
and so on).

It prints how long it will take, like "This takes about 12 minutes." Tell him that time, and that he can wait
or come back later. When it finishes, its last lines name the file it saved, `workspace/leads/<run>/raw.csv`:
remember `<run>`.

If it prints `✖`, relay it with its next step in plain words. For a map search problem, see
`docs/TROUBLESHOOTING.md#map-search`.

## 3. Keep only the ones with no website

Run `node scripts/filter-leads.mjs workspace/leads/<run>`. It drops closed places, chains, places already
seen in earlier searches, and every place that lists a website. Tell him its summary in one line, like
"212 places found, 31 have no website listed. Now I'll check each one."

If none are left, say so and suggest trying other towns with `/find-leads <town> <state>`. Stop there.

## 4. Check each one on the web

A listing with no website on Google Maps may still have one. Check each candidate, about 20 at a time:

1. Get the next batch: `node scripts/lead-info.mjs --next 20 workspace/leads/<run>`. It prints a JSON list of
   businesses nobody has checked yet, best first. An empty list `[]` means they've all been checked.
2. For each business, run WebSearch for `"<name>" <town> <state>`. When the name is generic (like "Lawn Care"
   or "Joe's Barber Shop"), add the phone number to the search.
3. Judge it by this rule. **A result counts only if its domain or title matches the business's distinctive
   name tokens, and the town or phone matches too. A chain or a same-name business elsewhere doesn't count.**
   Then pick one outcome:
   - `has_site`: a result that counts is the business's own website. A dead or parked domain the business owns
     also counts as `has_site`.
   - `confirmed_no_site`: the search worked and no result that counts is the business's own website. That
     includes a search where no result mentions the business at all: that's still `confirmed_no_site`.
     Facebook, Instagram, Yelp, Nextdoor, Angi, BBB and other directory or social pages are not a website.
   - `unsure`: only these three: the search failed, the search came back with no results, or a result may
     be the business's own website and you can't tell whether it is. For example, a result whose domain
     matches the business's name but shows no town or phone is `unsure`, not `confirmed_no_site`. A failed
     search is never `confirmed_no_site`.
4. Write the batch with the Write tool to `workspace/leads/<run>/batch-<n>.json` (`n` = 1, 2, 3…), one entry
   per business, with the evidence: what you searched and what decided it, with the link.
   ```json
   [
     {"id": "7655550100", "outcome": "confirmed_no_site", "evidence": "Searched \"Bob's Lawn Care\" Delphi IN: only a Facebook page (https://www.facebook.com/...)"},
     {"id": "7655550111", "outcome": "has_site", "evidence": "Own site https://smithtree.example shows the same phone"}
   ]
   ```
   `id` is the `id` from step 1.
5. Save it: `node scripts/record-check.mjs workspace/leads/<run> --batch workspace/leads/<run>/batch-<n>.json`.
   If it prints `✖`, nothing was saved: fix what it lists in the file and run it again.
6. Tell him one progress line, like "Batch 2: 20 checked, 9 have no website, 8 have one, 3 unsure. 17 found so
   far."

Repeat until one of these:
- 25 businesses in this session came back `confirmed_no_site`;
- step 1 returns `[]` (every candidate is checked);
- he says stop.

25 keeps each run inside his Claude usage limits. If he hits a usage limit partway, tell him he can type
`/find-leads more` later to carry on (see `docs/TROUBLESHOOTING.md#usage-limits`).

## 5. Make the call sheet

Run `node scripts/make-sheet.mjs workspace/leads/<run>`.

## 6. Tell him the results

From its output, tell him:
- the funnel, from its `Funnel:` line: places found, then with no website listed, then checked, then confirmed
  with no website;
- the top 10 businesses, as it lists them;
- where the sheet is (`call-sheet.csv`; it opens in Excel or Google Sheets), and `unsure.csv` if there is one:
  those are worth a look by hand;
- this sentence, word for word, on its own line:

  This list has not been checked against the Do-Not-Call registry. Read docs/CALLING-RULES.md before calling.

Point him to `docs/CALLING-RULES.md` for when and how he may call. Don't write him a script or tell him what to
say on a call. To make a demo site for one of them, he types `/build-site <business>`.

If more candidates are left unchecked, tell him `/find-leads more` keeps going.
