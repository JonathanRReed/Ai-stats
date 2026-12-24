/** The columns of every model table, and how a row carries their values. Apart from model-list.ts because the browser needs only this. */
import type { ModelRow } from './model-list';

/** Sortable columns, in table order. The browser reads a row's values from one attribute in this order. */
export const MODEL_COLUMNS = [
  { key: 'index', label: 'Index', missing: 'no Index', best: 'desc' },
  { key: 'cost', label: 'Cost per task', missing: 'no cost per task', best: 'asc' },
  { key: 'seconds', label: 'Time per task', missing: 'no time per task', best: 'asc' },
  { key: 'input', label: 'Input', missing: 'no input price', best: 'asc' },
  { key: 'output', label: 'Output', missing: 'no output price', best: 'asc' },
  { key: 'speed', label: 'Speed', missing: 'no speed', best: 'desc' },
  { key: 'released', label: 'Released', missing: 'no release date', best: 'desc' },
] as const;
export type ModelColumn = (typeof MODEL_COLUMNS)[number]['key'];
export type Direction = 'asc' | 'desc';

/** The values of one row as an attribute: "65,11.56,1566,4,20,128,20261221", with nothing where nothing was measured. */
export const packValues = (row: ModelRow): string =>
  MODEL_COLUMNS.map(({ key }) => key === 'released' ? (row.released ?? '').replaceAll('-', '') : row[key] === null ? '' : String(Number(row[key].toPrecision(6)))).join(',');
export const unpackValues = (packed: string): Record<ModelColumn, number | null> => {
  const parts = packed.split(',');
  return Object.fromEntries(MODEL_COLUMNS.map(({ key }, index) => [key, parts[index] ? Number(parts[index]) : null])) as Record<ModelColumn, number | null>;
};
