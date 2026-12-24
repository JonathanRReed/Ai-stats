/**
 * Writes public/data/change-history.json: every score revision and new result between the committed
 * versions of the public snapshots, ending with the files in the working tree. The refresh job runs
 * it after collecting and before committing. It needs a full clone and stops in a shallow one.
 */
import {readFile, writeFile} from 'node:fs/promises';
import {buildChangeHistory, CHANGE_HISTORY_FILE} from '../src/lib/change-history';
import {EPOCH_SNAPSHOT_FILE, epochVersion, publisherSnapshotFile, publisherVersion, readFileHistory} from '../src/lib/change-log-history';
import {PUBLISHER_NAMES} from '../src/lib/publisher-evidence';

const tracked = [
  {file: EPOCH_SNAPSHOT_FILE, adapt: epochVersion},
  ...Object.keys(PUBLISHER_NAMES).map((key) => ({file: publisherSnapshotFile(key), adapt: (raw: unknown) => publisherVersion(raw, key)})),
];
const histories = await Promise.all(tracked.map(async ({file, adapt}) => {
  const current = adapt(JSON.parse(await readFile(file, 'utf8')));
  if (!current) throw new Error(`${file} is not a snapshot`);
  return [...await readFileHistory(file, adapt), current];
}));
const history = buildChangeHistory(histories);
await writeFile(CHANGE_HISTORY_FILE, JSON.stringify(history) + '\n');
const count = (of: (source: (typeof history.sources)[number]) => number) => history.sources.reduce((sum, source) => sum + of(source), 0);
console.log(`${CHANGE_HISTORY_FILE}: ${count((source) => source.revisions.length)} revisions and ${count((source) => source.newResults.reduce((sum, group) => sum + group.results.length, 0))} new results since ${history.since}, from ${history.sources.length} sources.`);
