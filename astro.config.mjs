// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { siteData } from './scripts/site-data-integration.mjs';
import { chartScripts } from './scripts/chart-scripts-integration.mjs';
import { scriptGroups } from './scripts/script-groups.mjs';

// https://astro.build/config
export default defineConfig({
  site: 'https://aistats.jonathanrreed.com',
  trailingSlash: 'never',
  build: {
    format: 'file',
    // In the page, so the first paint waits for one request less than with files. Fonts are the exception (Layout.astro).
    inlineStylesheets: 'always',
  },
  integrations: [react(), siteData(), chartScripts()],
  vite: {
    plugins: [tailwindcss()],
    environments: { client: { build: { rolldownOptions: { output: { codeSplitting: { groups: scriptGroups } } } } } },
    // Radix and cmdk ship ESM that Astro must bundle for the island rather
    // than externalize, or the dialog loses its context on hydration.
    ssr: { noExternal: ['radix-ui', 'cmdk'] },
  },
  compressHTML: true,
});
