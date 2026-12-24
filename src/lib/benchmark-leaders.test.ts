import { expect, test } from 'bun:test';
import { benchmarkLead, formatGap, leadingLab } from './benchmark-leaders';
import { scoreStrip } from './benchmark-level-leads';
import { buildCohorts, makeRun } from './benchmark-pages';

type Entry = [name: string, value: number, release?: string];
const cohort = (entries: Entry[], { unit = 'percent' as const, higher = true, lab = null as string | null }: { unit?: 'percent' | 'native'; higher?: boolean; lab?: string | null } = {}) =>
  buildCohorts(entries.map(([modelName, value, releaseDate = null], index) => makeRun({
    id: String(index), modelKey: modelName, modelName, lab, modelPath: null, value, stderr: null, unit, metric: 'Score', version: null,
    conditions: null, releaseDate, evaluationDate: null, sourceName: null, sourceUrl: null,
  })), () => higher)[0];

test('second place is the next model, not another level of the leader', () => {
  const lead = benchmarkLead(cohort([['Claude Fable 5.2 (max)', 86.29, '2026-11-09T00:00:00Z'], ['Claude Fable 5.2 (xhigh)', 84.86], ['GPT-6 Astra (max)', 80.1]]))!;
  expect(lead.second?.modelName).toBe('GPT-6 Astra (max)');
  expect(formatGap(lead)).toBe('+6.2 pp');
  expect(lead.released).toBe('2026-11-09');
  expect([lead.parts.model, lead.parts.effort]).toEqual(['Claude Fable 5.2', 'Max']);
});

test('a lab prefix does not make the same model its own rival', () => {
  const lead = benchmarkLead(cohort([['openai/gpt-6-astra', 90], ['GPT 6 Astra (max)', 88], ['gemini-4-neon', 70]]))!;
  expect(lead.second?.modelName).toBe('gemini-4-neon');
});

test('where lower is better the lowest score leads and the gap stays positive', () => {
  const lead = benchmarkLead(cohort([['A', 3.1], ['B', 1.8]], { higher: false }))!;
  expect(lead.leader.modelName).toBe('B');
  expect(formatGap(lead)).toBe('+1.3 pp');
});

test('ties, gaps finer than the printed score, and boards with one model', () => {
  expect(formatGap(benchmarkLead(cohort([['A', 100], ['B', 100]]))!)).toBe('Tie');
  expect(formatGap(benchmarkLead(cohort([['A', 44.65], ['B', 44.64]]))!)).toBe('<0.1 pp');
  // Both print 96.8%, so "+0.1 pp" between them would read as a mistake.
  expect(formatGap(benchmarkLead(cohort([['A', 96.84], ['B', 96.76]]))!)).toBe('<0.1 pp');
  expect(formatGap(benchmarkLead(cohort([['A', 1820.3], ['B', 1800.3]], { unit: 'native' }))!)).toBe('+20');
  const alone = benchmarkLead(cohort([['A (max)', 50], ['A (low)', 40]]))!;
  expect([alone.second, alone.gap, formatGap(alone), alone.released]).toEqual([null, null, null, null]);
  expect(benchmarkLead(undefined)).toBeNull();
});

test('labs are spelled one way and never guessed from an unknown name', () => {
  expect(leadingLab('openai', 'x')).toBe('OpenAI');
  expect(leadingLab(null, 'Claude Opus 5.6')).toBe('Anthropic');
  expect(leadingLab(null, 'Fable 5.1')).toBeNull();
  expect(leadingLab('antgroup', 'antgroup/finix')).toBe('antgroup');
});

test('the strip puts percent on 0 to 100 and other units on the range that is shown', () => {
  expect(scoreStrip(cohort([['A', 80], ['B', 20.2], ['C', 20.4]]))).toEqual({ low: 0, high: 100, view: '0 0 100 8', leader: 80, paths: [{ tag: 'unknown', out: false, d: 'M20 0v8M80 0v8' }] });
  expect(scoreStrip(cohort([['A', 1500], ['B', 1000]], { unit: 'native' }))).toMatchObject({ view: '0 0 100 8', leader: 100 });
  // Max is off at the start, so the best score shown stands at the right end.
  expect(scoreStrip(cohort([['A (max)', 1500], ['A (high)', 1250], ['B', 1000]], { unit: 'native' }))).toMatchObject({ view: '0 0 50 8', leader: 100, paths: [{ tag: 'max s', out: true }, { tag: 'high', out: false }, { tag: 'unknown', out: false }] });
  expect(scoreStrip(cohort([['A', 5]], { unit: 'native' }))).toBeNull();
});
