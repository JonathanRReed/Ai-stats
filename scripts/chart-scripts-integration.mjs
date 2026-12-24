import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { askForChartScripts, siteReader } from './page-weight.mjs';

/** Writes each page's list of chart scripts into it. The file names are only known once the build is done. */
export const chartScripts = () => ({
  name: 'chart-scripts',
  hooks: {
    'astro:build:done': ({ dir, logger }) => {
      const root = fileURLToPath(dir), read = siteReader(root);
      let pages = 0;
      for (const name of readdirSync(root, { recursive: true }).filter(name => name.endsWith('.html'))) {
        const path = join(root, name), html = readFileSync(path, 'utf8'), asking = askForChartScripts(html, read);
        if (asking === html) continue;
        writeFileSync(path, asking);
        pages += 1;
      }
      logger.info(`${pages} pages ask for their chart's scripts early`);
    },
  },
});
