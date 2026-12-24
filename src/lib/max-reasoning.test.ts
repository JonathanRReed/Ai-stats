import { describe, expect, it } from 'bun:test';
import { benchmarkLead } from './benchmark-leaders';
import { boardAtLevels } from './benchmark-level-leads';
import { hiddenMaxRuns } from './benchmark-suggestions';
import type { LeaderRow } from './benchmark-pages';
import { catalogLevel, hiddenMax, namedLevel, recordLevel, runLevel, runResult, withoutMax } from './max-reasoning';
import { DEFAULT_OFF } from './levels';
import { rankModelFamilies } from './model-family-ranking';
import type { ExplorerModel } from './compare-series';

const record = (family: string, reasoning: string, intelligence: number | null, extra: Partial<ExplorerModel> = {}) =>
  ({ id: `${family}:${reasoning}`, source: 'aa', provider: 'Lab', family, reasoning, current: true, intelligence, ...extra }) as ExplorerModel;
const scored = catalogLevel((model: ExplorerModel) => typeof model.intelligence === 'number');
const hidden = (models: ExplorerModel[]) => [...hiddenMax(models, scored)].map((model) => model.id);

describe('which Max results are hidden', () => {
  it('hides Max when a lower level of the same model has the number', () => {
    expect(hidden([record('Opus', 'max', 65), record('Opus', 'xhigh', 63), record('Opus', 'low', 50)])).toEqual(['Opus:max']);
  });
  it('hides a level above Max with it', () => {
    expect(hidden([record('Astra', 'persistent', 61), record('Astra', 'max', 61), record('Astra', 'xhigh', 59)])).toEqual(['Astra:persistent', 'Astra:max']);
    expect(hidden([record('Astra', 'persistent', 61), record('Astra', 'max', 61)])).toEqual([]);
  });
  it('keeps Max when it is the only level, or the only one with the number', () => {
    expect(hidden([record('Solo', 'max', 40)])).toEqual([]);
    expect(hidden([record('Kimi', 'max', 48), record('Kimi', 'high', null)])).toEqual([]);
  });
  it('keeps Max when the only other record has reasoning off or no recorded level', () => {
    expect(hidden([record('Opus', 'max', 60), record('Opus', 'none', 41), record('Opus', 'unknown', 45)])).toEqual([]);
  });
  it('never lets another lab, another source or a retired record stand in', () => {
    expect(hidden([record('One', 'max', 60), record('One', 'high', 55, { provider: 'Other' }), record('One', 'high', 55, { current: false })])).toEqual([]);
    expect(hidden([record('One', 'max', 60, { source: 'openrouter' }), record('One', 'high', 55, { source: 'openrouter' })])).toEqual([]);
  });
  it('leaves a lab whose top level is not called max alone', () => {
    expect(hidden([record('Gemini', 'high', 61), record('Gemini', 'low', 52)])).toEqual([]);
  });
  it('reads database rows and publisher names the same way', () => {
    const rows = [{ name: 'Claude Opus 5.6 (Max, Default Fallback)', company_name: 'Anthropic' }, { name: 'Claude Opus 5.6 (Xhigh, Default Fallback)', company_name: 'Anthropic' }];
    expect(withoutMax(rows, recordLevel(() => true))).toEqual([rows[1]]);
    expect(namedLevel('Claude Opus 5.6 (Max, Default Fallback)')).toEqual({ model: 'claude opus 5.6', level: 'max' });
    expect(namedLevel('Claude Opus 5.6 (Xhigh)')).toEqual({ model: 'claude opus 5.6', level: 'xhigh' });
    expect(namedLevel('GPT-5.6 Sol Max Effort')).toEqual({ model: 'gpt-5.6 sol', level: 'max' });
    expect(namedLevel('Claude 5 Opus Thinking High Effort')).toEqual({ model: 'claude 5 opus', level: 'high' });
    expect(namedLevel('Gemini 4 Neon')).toEqual({ model: 'gemini 4 neon', level: null });
  });
});

describe('benchmark runs without Max', () => {
  it('reads a level from the name first, then from the run’s settings', () => {
    expect(runLevel({ name: 'Claude Opus 5.6 · Codex CLI · max', reasoning: 'max' })).toEqual({ model: 'claude opus 5.6 · codex cli', level: 'max' });
    expect(runLevel({ name: 'Claude Opus 5.6 (high)', reasoning: 'unknown' })).toEqual({ model: 'claude opus 5.6', level: 'high' });
    expect(runLevel({ name: 'Claude Opus 5.6', reasoning: 'max' })).toEqual({ model: 'claude opus 5.6', level: 'max' });
  });
  it('gives a run the level its row shows beside the name', () => {
    const level = (modelName: string, conditions: Record<string, string> | null = null) => runResult({ modelName, conditions }).level;
    expect([level('A', { reasoningEffort: 'adaptive/max' }), level('A', { configuration: 'xHigh' }), level('A (none)'), level('A (low)', { reasoningEffort: 'high' })]).toEqual(['max', 'xhigh', 'none', 'low']);
    expect([level('Claude Fable 5.1 Max Effort'), level('A (unknown thinking)'), level('A'), level('A (16k thinking)')]).toEqual(['max', null, null, '16k thinking']);
  });
  it('leaves out only the Max runs this benchmark has a lower level for', () => {
    const run = (id: string, name: string, reasoning = 'unknown') => ({ id: `publisher:${id}`, source: 'publisher', sourceModelId: id, name, reasoning, current: true });
    const catalog = [run('a-max', 'A · max', 'max'), run('a-high', 'A · high', 'high'), run('b-max', 'B · max', 'max'), run('b-high', 'B · high', 'high')];
    const scores = (...ids: string[]) => ids.map((modelVersion) => ({ modelVersion, sourceKey: 'livebench', value: 1 }));
    expect([...hiddenMaxRuns(catalog, scores('a-max', 'a-high', 'b-max'))]).toEqual(['publisher:a-max']);
  });
  it('names the next leader, and the same one when nothing lower was run', () => {
    const board = (...rows: [string, number][]) => ({ leaderboard: rows.map(([modelName, value]) => ({ modelName, value, lab: 'Lab', unit: 'points', conditions: null, releaseDate: null }) as unknown as LeaderRow) });
    const lead = (cohort: ReturnType<typeof board>) => benchmarkLead(boardAtLevels(cohort))!.leader.modelName;
    expect(lead(board(['A (Max)', 70], ['B (High)', 65], ['A (High)', 60]))).toBe('B (High)');
    expect(lead(board(['A (Max)', 70], ['B (High)', 65]))).toBe('A (Max)');
  });
});

describe('ranks without Max', () => {
  const rows = [
    { id: 'a-max', name: 'A (Max)', company_name: 'Lab', score: 70 }, { id: 'a-high', name: 'A (High)', company_name: 'Lab', score: 60 },
    { id: 'b', name: 'B (High)', company_name: 'Lab', score: 65 }, { id: 'c', name: 'C (Max)', company_name: 'Lab', score: 50 },
  ];
  it('ranks every model by the level that is left, and drops nobody', () => {
    expect(rankModelFamilies(rows, 'score').map((family) => family.best.id)).toEqual(['a-max', 'b', 'c']);
    expect(rankModelFamilies(rows, 'score', { off: DEFAULT_OFF }).map((family) => family.best.id)).toEqual(['b', 'a-high', 'c']);
  });
});
