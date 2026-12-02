# Site notes

A one-page Astro + Tailwind site. Build it with `npm run build`; the finished site is `dist/`.

## Where things live

- `site.json`: every business fact (name, trade, phone, town, hours, area, services, reviews,
  rating). Pages read facts only from here, through `src/lib/site.mjs`. Change a fact here, never in a page.
- `src/pages/index.astro`: the page, a list of sections.
- `src/components/sections/`: one file per section. A section with no data in `site.json` renders nothing.
  Starter sections carry `data-starter`. Restyle or replace each one, then remove `data-starter`.
- `src/components/CallButton.astro`: the tap-to-call bar fixed to the bottom on phones.
- `src/layouts/Layout.astro`: title, description, noindex or canonical, favicon.
- `src/styles/global.css`: the design tokens (colors, fonts) in `@theme`.
- `src/assets/photos/`: photos as `photo-<n>.jpg|png|webp`. `photos.json` gives each one its `alt`
  (what the photo shows) and `source` (where it came from). Use them through `src/lib/photos.mjs`,
  which feeds astro:assets `<Image>`.
- `integrations/site-files.mjs`: writes `robots.txt`, `_headers`, `sitemap.xml` and `lsk-build.txt` after each build.

## Turning the demo into the real site

1. In `site.json`, set `"demo": false` and set `"url"` to the real address (the full address, starting with `https://`).
   That removes noindex and adds a canonical link and `sitemap.xml`.
2. To turn on the contact form, set `"form": {"endpoint": "<form URL>"}` (for example a Formspree form URL).
   The form sends name, phone and message, and a hidden `_gotcha` field that catches spam bots.
   On a demo the form stays hidden and the phone number shows instead.

## The check

`npm run check` builds the site, then checks `dist/` against `site.json`:
no placeholder text, every `tel:` link matches the phone, every image has alt text,
no starter section left on a real site (`"sample": false`), page weight (600 KB per file, 4 MB in total),
and noindex on a demo or canonical, sitemap and `url` on a real site.
It ends with `✓ All checks passed (demo mode)` or `(production mode)`, or lists what to fix.
