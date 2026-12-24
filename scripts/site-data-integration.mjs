import { describeReads, openSiteData, readReport } from '../src/lib/site-data.ts';

/** Opens the saved copy before any page asks for data, and says in the build log what the build read. */
export const siteData = () => ({
  name: 'site-data',
  hooks: {
    'astro:build:start': async ({ logger }) => {
      const data = await openSiteData(process.env, true);
      logger.info(data ? `Building from the data saved at ${data.savedAt}` : 'No saved data: this build reads the database');
    },
    'astro:build:done': ({ logger }) => {
      const report = readReport();
      logger.info(describeReads(report));
      for (const address of report.database.keys()) logger.warn(`Read from the database: ${address.split('\n')[0].slice(0, 300)}`);
      for (const address of report.failed) logger.warn(`Could not be read: ${address.split('\n')[0].slice(0, 300)}`);
      if (process.env.AI_STATS_COPY_ONLY && report.failed.size) throw new Error('The saved copy does not hold every read this build makes');
    },
  },
});
