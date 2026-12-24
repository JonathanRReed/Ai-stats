import { expect, test } from 'bun:test';
import { groupLabModels } from './lab-models';
import { buildModelRows } from './model-list';

const record = (name: string, index: number | null) => ({ id: name, path: `/models/${name}`, name, provider: 'Lab', indexes: [{ key: 'aa_intelligence_index', value: index }], pricing: [], speed: [] });

test('a model is one row that shows its best level and opens to all of them, least effort first', () => {
  const rows = buildModelRows([record('Opus (Low)', 59), record('Opus (Max)', 65), record('Haiku', 20), record('Opus (High)', 61), record('Opus (Preview)', null)], new Map());
  expect(groupLabModels(rows).map(({ name, lead, levels }) => [name, lead.name, levels.map((level) => level.parts.effort)])).toEqual([
    ['Opus', 'Opus (Max)', ['Low', 'High', 'Max']], ['Haiku', 'Haiku', [null]], ['Opus Preview', 'Opus (Preview)', [null]],
  ]);
});
