import { expect, test } from 'bun:test';
import { buildLabPages, labPageDescription } from './lab-pages';
import { countModels, groupLabModels } from './lab-models';
import { buildModelRows } from './model-list';

const record = (name: string, index: number | null) => ({ id: name, path: `/models/${name}`, name, provider: 'Lab', indexes: [{ key: 'aa_intelligence_index', value: index }], pricing: [], speed: [] });

test('a model is one row that shows its best level and opens to all of them, least effort first', () => {
  const rows = buildModelRows([record('Opus (Low)', 59), record('Opus (Max)', 65), record('Haiku', 20), record('Opus (High)', 61), record('Opus (Preview)', null)], new Map());
  expect(groupLabModels(rows).map(({ name, lead, levels }) => [name, lead.name, levels.map((level) => level.parts.effort)])).toEqual([
    ['Opus', 'Opus (Max)', ['Low', 'High', 'Max']], ['Haiku', 'Haiku', [null]], ['Opus Preview', 'Opus (Preview)', [null]],
  ]);
});

test('Labs, a lab\'s page and Models count the same models, however many effort levels each has', () => {
  const at = (provider: string, name: string, index: number | null) => ({ ...record(name, index), id: `${provider}/${name}`, provider, context: [], lastSeenDate: '2026-12-24' });
  const records = [
    at('A', 'Opus (Low)', 59), at('A', 'Opus (Max)', 65), at('A', 'Opus (Preview)', null), at('A', 'Haiku', 20),
    at('B', 'Opus (Max)', 40), at('B', 'Mini (Non-reasoning)', 10), at('B', 'Mini (High)', 12),
  ];
  const rows = buildModelRows(records, new Map());
  const pages = buildLabPages(records as never);
  expect(countModels(rows)).toBe(5);
  expect(pages.reduce((sum, page) => sum + page.modelCount, 0)).toBe(5);
  for (const page of pages) {
    const own = rows.filter((row) => row.provider === page.provider);
    expect(groupLabModels(own)).toHaveLength(page.modelCount);
    expect(own.filter((row) => !row.otherLevel)).toHaveLength(page.modelCount);
    expect(labPageDescription(page)).toContain(`: ${page.modelCount} models`);
  }
});
