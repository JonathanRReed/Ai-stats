import {expect,test} from 'bun:test';
import {collectDirectBenchmarks} from './collect-direct-benchmarks.mjs';
import {normalizeTerminalBench} from './direct-benchmarks.mjs';

const fixture = await Bun.file(new URL('./fixtures/terminal-leaderboard-view.html', import.meta.url)).text();
const flight: string = JSON.parse(fixture.split('self.__next_f.push(')[1].split(')</script>')[0])[1];
const [,viewRecord] = flight.split('\n');
const view = JSON.parse(viewRecord.slice(viewRecord.indexOf(':')+1))[3];
const fetchedAt = '2026-12-09T19:00:00Z';
const pageWithChunks = (...chunks: string[]) => chunks.map(chunk =>
 '<script>self.__next_f.push('+JSON.stringify([1,chunk])+')</script>').join('');

async function collect(page: string) {
 const requests: Array<{url: string; method: string}> = [];
 const results = await collectDirectBenchmarks({sources: ['terminal-bench'], now: () => fetchedAt, fetchImpl: async (url, init) => {
  requests.push({url: String(url), method: init?.method ?? 'GET'});
  return new Response(page);
 }});
 return {result: results[0], requests};
}

test('Terminal collector reads the pinned 4.1 board from the current Harbor page', async () => {
 const {result, requests} = await collect(fixture);
 expect(result.status).toBe('ready');
 expect(requests).toEqual([
  {url: 'https://hub.harborframework.com/orgs/terminal-bench/datasets/terminal-bench/5?leaderboard=4-1-0&tab=leaderboard', method: 'GET'},
 ]);
 expect(result.snapshot?.benchmarkVersion).toBe('4.1.0');
 expect(result.snapshot?.records).toHaveLength(3);
 expect(result.snapshot?.records[0]).toMatchObject({
  label: 'Copilot Fusion', score: 71.21, conditions: {agent: 'GitHub Copilot', trials: 330},
  confidence95HalfWidth: 2.88, evaluatedAt: null,
  modelReleasedAt: '2026-11-17', submittedAt: '2026-11-16T19:37:47.294Z',
 });
 expect(result.snapshot?.observedAt).toBe('2026-11-17T17:27:40.258Z');
});

test('a newer Terminal benchmark release requires review before collection', async () => {
 const newer = flight.replaceAll('4-1-0', '4-2-0');
 for (const page of [
  pageWithChunks(newer),
  pageWithChunks(flight.replace('"datasetRef":"5"', '"datasetRef":"6"')),
  pageWithChunks(flight.replace('"title":"Terminal-Bench 4.1"}]', '"title":"Terminal-Bench 4.1"},{"name":"4-2-0"}]')),
 ]) {
  const {result, requests} = await collect(page);
  expect(result).toMatchObject({status: 'unavailable', error: 'Terminal-Bench version changed; review before updating'});
  expect(requests).toHaveLength(1);
 }
});

test('Terminal Flight records can span chunks and must belong to the leaderboard view', async () => {
 const split = flight.indexOf('LeaderboardView')+9;
 expect((await collect(pageWithChunks(flight.slice(0,split),flight.slice(split)))).result.status).toBe('ready');
 expect((await collect(pageWithChunks(flight.replace('LeaderboardView','OtherView')))).result.status).toBe('unavailable');
 expect((await collect(pageWithChunks(flight+viewRecord+'\n'))).result.status).toBe('unavailable');
});

test('Terminal rows reject a foreign board ID, duplicates, invalid scores and bad trial counts', () => {
 const first = view.rows[0];
 for (const row of [
  {...first, leaderboard_id: 'foreign'},
  {...first, metrics: {...first.metrics, accuracy: 101}},
  {...first, metrics: {...first.metrics, accuracy: '71.21'}},
  {...first, metrics: {...first.metrics, n_trials: 0}},
  {...first, metrics: {...first.metrics, n_trials: 1.5}},
  {...first, status: 'unknown'},
  null,
 ]) {
  expect(() => normalizeTerminalBench({...view, rows: [row]}, fetchedAt)).toThrow();
 }
 expect(() => normalizeTerminalBench({...view, rows: [first, first]}, fetchedAt)).toThrow();
 expect(() => normalizeTerminalBench({...view, canSeeHidden: true}, fetchedAt)).toThrow();
});

test('hidden Terminal rows cannot advance the published observation date', () => {
 const first = view.rows[0];
 const hidden = {...first, id: 'hidden', status: 'hide', updated_at: '$D2026-11-30T16:00:00Z'};
 const result = normalizeTerminalBench({...view, rows: [first, hidden]}, fetchedAt);
 expect(result.records).toHaveLength(1);
 expect(result.observedAt).toBe('2026-11-17T17:27:40.258Z');
});
