/** Refresh public/data/aa-pages.json. A failed or refused read keeps the last snapshot and its date. */
import { readFile, writeFile } from 'node:fs/promises';
import { AA_LEADERBOARD_URL, AA_PAGES_ENABLED, AA_MODELS_URL, acceptAaPages, normalizeAaPages, readIsDue } from './aa-pages.mjs';

const FILE = new URL('../public/data/aa-pages.json', import.meta.url);
const read = async url => {
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000), headers: { 'user-agent': 'benchmark-evidence-reader/1.0' } });
  // A refusal is an answer: it is reported, and never retried or worked around.
  if (!response.ok) throw new Error(url + ' answered ' + response.status);
  return response.text();
};

const previous = await readFile(FILE, 'utf8').then(JSON.parse, () => null);
if (!AA_PAGES_ENABLED) {
  console.log('Reading Artificial Analysis pages is switched off.');
} else if (!readIsDue(previous, Date.now())) {
  console.log('Artificial Analysis pages were read ' + previous.fetchedAt + '. Keeping that snapshot.');
} else {
  try {
    const leaderboard = await read(AA_LEADERBOARD_URL);
    const models = await read(AA_MODELS_URL);
    const next = acceptAaPages(previous, normalizeAaPages({ leaderboard, models, fetchedAt: new Date().toISOString() }));
    await writeFile(FILE, JSON.stringify(next) + '\n');
    const count = key => next.records.filter(record => record[key] !== null).length;
    console.log(`Artificial Analysis pages: ${next.records.length} models, ${count('secondsPerTask')} with time, ${count('outputTokensPerTask')} with tokens, ${count('contextWindowTokens')} with a context window.`);
  } catch (error) {
    if (!previous) throw error;
    console.log('::warning::Artificial Analysis pages were not refreshed, so the snapshot from ' + previous.fetchedAt + ' stays. ' + error.message);
  }
}
