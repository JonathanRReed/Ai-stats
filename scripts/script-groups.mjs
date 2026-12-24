/**
 * Joins the small modules pages share. On their own they became some 25 files on Home, most under 2 kB, and each
 * costs a request, its headers and, on a phone, another wait before the page answers a tap.
 */
export const scriptGroups = [
  // One file for whatever draws a chart, a game or the search dialog.
  { name: 'react', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/, priority: 30 },
  // Loaded by every page: prefetch, the search shortcut and the bundler's own helpers.
  { name: 'site', test: /astro[\\/]dist[\\/]prefetch|preload-helper|rolldown[\\/]runtime|lazy-model-search|model-search-shortcut|viewed-models/, priority: 20 },
  // Modules used by exactly the same pages share a file. No size to merge up to: with one, small files joined their
  // neighbors whoever used them, and the 404 and Compare pages got 100 kB of chart code they never run.
  { name: 'shared', test: /[\\/]src[\\/]/, minShareCount: 2, entriesAware: true, priority: 10 },
];
