import { loadEnv } from 'vite';
import { describeReads, openSiteData, readReport } from '../src/lib/site-data.ts';

/** The public settings, from the environment or a local .env file. */
const settings = () => ({ ...loadEnv('production', process.cwd(), 'PUBLIC_'), ...process.env });
const place = address => address.split('\n')[0].slice(0, 300);

/** Opens the saved copy before any page asks for data, says what the build read, and stops it when a read failed. */
export const siteData = () => ({
  name: 'site-data',
  hooks: {
    'astro:build:start': async ({ logger }) => {
      const env = settings();
      const missing = ['PUBLIC_SUPABASE_URL', 'PUBLIC_SUPABASE_ANON_KEY'].filter(name => !env[name]);
      if (missing.length) throw new Error(`${missing.join(' and ')} not set, so the site has no data to build from. Locally, copy .env from the main checkout.`);
      const data = await openSiteData(env, true);
      logger.info(data ? `Building from the data saved at ${data.savedAt}` : 'No saved data: this build reads the database');
    },
    'astro:build:done': ({ logger }) => {
      const report = readReport();
      logger.info(describeReads(report));
      for (const address of report.database.keys()) logger.warn(`Read from the database: ${place(address)}`);
      // Many pages show an empty state after a failed read. That is right for a visitor and wrong for a build.
      if (report.failed.size) throw new Error(`Release blocked: ${report.failed.size} reads failed, first ${place([...report.failed][0])}`);
    },
  },
});
