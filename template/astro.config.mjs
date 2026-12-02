import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { lskSiteFiles } from './integrations/site-files.mjs';

const site = JSON.parse(readFileSync(new URL('./site.json', import.meta.url), 'utf8'));

export default defineConfig({
  // The real address, used for the canonical link once "demo" is false. A malformed one is
  // left out so the build still finishes and `npm run check` can say what is wrong.
  site: URL.canParse(site.url) ? site.url : undefined,
  integrations: [lskSiteFiles(site)],
  vite: { plugins: [tailwindcss()] },
});
