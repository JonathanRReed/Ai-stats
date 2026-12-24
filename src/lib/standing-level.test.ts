import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ComparisonChart from '../components/compare/ComparisonChart';
import ModelSelector from '../components/compare/ModelSelector';
import { buildCompareSeries, type ExplorerModel } from './compare-series';
import { parseCompareState } from './compare-state';
import { endpointLabels } from './endpoint-labels';
import { strongestRecord } from './head-to-head';
import { rankModelFamilies } from './model-family-ranking';
import { buildModelRows } from './model-list';
import { chartFamilyKey, standingFirst } from './point-keys';
import { recentModelReleases } from './recent-models';
import { standsFirst } from './standing-level';

const NAME = 'Astra (Persistent)', CHEAP = 'Astra (Max)';
const model = (id: string, reasoning: string, intelligence: number, aaTaskCost: number | null, outputSpeed = 50) => ({
  id, name: `Astra (${reasoning})`, family: 'Astra', provider: 'Lab', reasoning, source: 'aa', sourceModelId: id, current: true,
  intelligence, aaTaskCost, outputSpeed, priceBlended: 16, indexVersion: '4.0', performancePrompt: 'long',
}) as ExplorerModel;
const high = model('high', 'high', 58, 4.1, 53), max = model('max', 'max', 61, 8.71), persistent = model('persistent', 'persistent', 61, 30.53);
const models = [persistent, high, max];

/** The level the chart prints beside the model's name. */
const labelled = (records: ExplorerModel[], chart: 'task-cost' | 'speed-intelligence' | 'cost-intelligence') => {
  const ids = records.map((record) => record.id);
  const { points } = buildCompareSeries({ models: records, observations: [] }, { ...parseCompareState(new URLSearchParams(), records, ids, chart), modelIds: ids, chart });
  expect(points).toHaveLength(records.length);
  const candidates = [...points].sort(standingFirst).map((point) => ({ id: point.id, group: chartFamilyKey(point), label: point.family, cx: point.x, cy: 100 - point.y }));
  return endpointLabels(candidates, { top: 0, bottom: 100 }).map((label) => label.id);
};
/** The level the Models list beside the chart prints. */
const listed = (records: ExplorerModel[]) => [...records].sort((a, b) =>
  standsFirst({ score: a.intelligence, cost: a.aaTaskCost, level: a.reasoning }, { score: b.intelligence, cost: b.aaTaskCost, level: b.reasoning }))[0].id;

describe('one level stands for a model, and a tied score goes to the cheaper one', () => {
  test('the chart names the level the list shows, on every axis and in any order', () => {
    for (const records of [models, [...models].reverse()]) {
      expect(listed(records)).toBe('max');
      for (const chart of ['task-cost', 'speed-intelligence', 'cost-intelligence'] as const) expect(labelled(records, chart)).toEqual(['max']);
    }
  });
  test('Explore prints one price for the model, beside the chart and in the list', () => {
    const ids = models.map((record) => record.id), none = () => undefined;
    const series = buildCompareSeries({ models, observations: [] }, { ...parseCompareState(new URLSearchParams(), models, ids, 'task-cost'), modelIds: ids });
    const chart = renderToStaticMarkup(createElement(ComparisonChart, { series, labels: true, endpointLane: true, activeId: null, onPreview: none, onPin: none, svgRef: { current: null } }));
    const beside = chart.slice(chart.indexOf('plot-lane plot-lane-part')).split('class="family-key"');
    const list = renderToStaticMarkup(createElement(ModelSelector, { models, selected: ids, suggestedIds: ids, includeHistory: false, chart: 'task-cost', metricId: '', presets: [], query: '', reasoningEfforts: [],
      measures: new Map(models.map((record) => [record.id, { intelligence: record.intelligence!, cost: record.aaTaskCost!, speed: 50 }])),
      onHistory: none, onReasoning: none, onToggle: none, onToggleFamily: none, onReset: none, onSuggested: none, onPreset: none, onQuery: none }));
    expect(beside).toHaveLength(2);
    for (const text of [...beside, list.slice(list.indexOf('class="family-row"'), list.indexOf('</button>', list.indexOf('class="family-row"')))]) {
      expect(text).toContain('8.71');
      expect(text).not.toContain('30.5');
    }
    // Both levels stay on the chart as points.
    expect(chart.match(/data-point="(max|persistent)"/g)).toHaveLength(2);
  });
  test('cheaper wins even when it is the higher level, and a better score still wins at any price', () => {
    expect(labelled([model('a', 'high', 61, 9), model('b', 'max', 61, 5)], 'task-cost')).toEqual(['b']);
    expect(labelled([max, model('top', 'persistent', 62, 30.53)], 'task-cost')).toEqual(['top']);
    // A dearer level that scores lower no longer speaks for the model.
    expect(labelled([model('off', 'none', 14, 0.93), model('on', 'xhigh', 24, 0.69)], 'task-cost')).toEqual(['on']);
  });
  test('an unrecorded or zero cost is never the cheaper one', () => {
    for (const cost of [null, 0]) expect(listed([model('unknown', 'high', 61, cost), max])).toBe('max');
    expect(listed([model('b', 'max', 61, null), model('a', 'high', 61, null)])).toBe('a');
  });
  test('Home, the Models list, the latest releases and Compare pick the same level', () => {
    const row = (id: string, name: string, cost: number) => ({ id, name, creator_name: 'Lab', aa_intelligence_index: 61, source_metadata: { index_cost: { cost_per_task: { total_cost: cost } } } });
    // Names sort the other way round here, so only the cost can decide.
    expect(rankModelFamilies([row('dear', CHEAP, 30.53), row('cheap', NAME, 8.71)], 'aa_intelligence_index')[0].best.id).toBe('cheap');
    const record = (id: string, name: string) => ({ id, name, provider: 'Lab', path: `/models/${id}`, indexes: [{ key: 'aa_intelligence_index', value: 61 }], pricing: [], speed: [] });
    const rows = buildModelRows([record('dear', NAME), record('cheap', CHEAP)], new Map([['dear', { taskCost: 30.53 }], ['cheap', { taskCost: 8.71 }]]));
    expect(rows.map(({ id, otherLevel }) => [id, otherLevel])).toEqual([['cheap', false], ['dear', true]]);
    const release = (id: string, name: string, taskCost: number) => ({ id, name, family: 'Astra', provider: 'Lab', releaseDate: '2026-12-01', current: true, score: 61, taskCost });
    expect(recentModelReleases([release('dear', CHEAP, 30.53), release('cheap', NAME, 8.71)], '2026-12-24').map(({ id }) => id)).toEqual(['cheap']);
    expect(strongestRecord([persistent, model('cheap', 'max', 61, 8.71)])?.id).toBe('cheap');
  });
});
