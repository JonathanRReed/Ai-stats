/** The rows behind every model table: Models, a lab's page and the order both sort by. Pure, so the browser shares it. */
import { modelDisplayFacets } from './model-name';
import { modelNameParts, modelTitle, type ModelNameParts } from './model-name-parts';
import { orderLevels } from './standing-level';

export type ModelRow = {
  id: string; path: string; name: string; parts: ModelNameParts; provider: string;
  index: number | null; cost: number | null; seconds: number | null;
  input: number | null; output: number | null; speed: number | null;
  /** YYYY-MM-DD. */
  released: string | null;
  /** Another level of the same model scores higher, or as high for less, so this row is not the one to show for it. */
  otherLevel: boolean;
};
type Metric = { key: string; value: number | null };
type SourceRecord = {
  id: string; path: string; name: string; provider: string;
  indexes: Metric[]; pricing: Metric[]; speed: Metric[];
};
export type ModelExtras = { taskCost?: number | null; releaseDate?: string | null };

const metric = (group: Metric[], key: string): number | null => group.find((item) => item.key === key)?.value ?? null;
/** A recorded cost of zero sits beside real token use, so it is unreported and not free. */
const positive = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
const day = (value: string | null | undefined): string | null =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value.slice(0, 10) : null;

export function buildModelRows(records: SourceRecord[], extras: ReadonlyMap<string, ModelExtras>): ModelRow[] {
  const listed = records.map((record): ModelRow => ({
    id: record.id, path: record.path, name: record.name, provider: record.provider,
    parts: modelNameParts(record.name),
    index: metric(record.indexes, 'aa_intelligence_index'),
    cost: positive(extras.get(record.id)?.taskCost),
    seconds: positive(metric(record.speed, 'aa_task_seconds')),
    input: metric(record.pricing, 'price_1m_input_tokens'),
    output: metric(record.pricing, 'price_1m_output_tokens'),
    speed: positive(metric(record.speed, 'median_output_tokens_per_second')),
    released: day(extras.get(record.id)?.releaseDate),
    otherLevel: false,
  })).sort(byIndex);
  const modelOf = (row: ModelRow) => `${row.provider}\n${modelTitle(row.parts)}`;
  const rows = orderLevels(listed, modelOf, (row) => ({ score: row.index, cost: row.cost, level: modelDisplayFacets(row.name).reasoning }));
  const seen = new Set<string>();
  for (const row of rows) {
    row.otherLevel = seen.has(modelOf(row));
    seen.add(modelOf(row));
  }
  return rows;
}

/** Highest Index, then the newest, then the cheapest, then the most effort: the order a list opens in. It never picks a model's level. */
export function byIndex(a: ModelRow, b: ModelRow): number {
  return (b.index ?? -1) - (a.index ?? -1)
    || (b.released ?? '').localeCompare(a.released ?? '')
    || byCost(a.cost, b.cost)
    || (b.parts.effortStep ?? -1) - (a.parts.effortStep ?? -1)
    || a.name.localeCompare(b.name, 'en', { numeric: true });
}

const byCost = (a: number | null, b: number | null) => a === b ? 0 : (a ?? Infinity) - (b ?? Infinity);

export type ModelGroup = { provider: string; id: string; rows: ModelRow[]; indexed: number };
/** One group per lab, the lab with the best row first. Labs with no Index follow, largest first. */
export function groupByLab(rows: ModelRow[]): ModelGroup[] {
  const groups = new Map<string, ModelRow[]>();
  for (const row of rows) groups.set(row.provider, [...(groups.get(row.provider) ?? []), row]);
  return [...groups].map(([provider, group]) => ({
    provider,
    id: provider.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'provider',
    rows: group,
    indexed: group.filter((row) => row.index !== null).length,
  })).sort((a, b) => (b.rows[0].index ?? -1) - (a.rows[0].index ?? -1)
    || b.rows.length - a.rows.length || a.provider.localeCompare(b.provider));
}

/** The top of the Index scale every row is drawn on: the next ten above the best score. */
export const indexCeiling = (rows: { index: number | null }[]): number =>
  Math.max(10, Math.ceil(Math.max(0, ...rows.map((row) => row.index ?? 0)) / 10) * 10);
