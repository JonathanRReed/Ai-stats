/** What a lab's row says at a glance: its best model, where its scores and costs sit, and how often it ships. Pure. */
import { modelNameParts, type ModelNameParts } from './model-name-parts';
import { groupReleases, type LabModel, type LabPage } from './lab-pages';
import { orderLevels } from './standing-level';

export type LabRow = {
  best: LabModel | null; parts: ModelNameParts | null;
  /** Every recorded Index and cost per task, each once, lowest first. */
  indexes: number[]; costs: number[];
  /** Cost per task of the best model, not of the cheapest. */
  cost: number | null;
  /** Releases in each of the last twelve calendar months, oldest first. One model at several levels is one release. */
  months: number[]; releases: number;
};

const positive = (value: number | null): value is number => value !== null && value > 0;
const ascending = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

/** Highest Index, then the newer model, then the cheaper one. Each model is judged by the level that stands for it. */
export function bestModel(models: LabModel[]): LabModel | null {
  const indexed = orderLevels(models.filter((model) => model.index !== null), (model) => model.family, (model) => ({ score: model.index, cost: model.taskCost, level: model.reasoning }));
  const seen = new Set<string>();
  return indexed.filter((model) => !seen.has(model.family) && seen.add(model.family)).sort((a, b) => b.index! - a.index! || (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '')
    || (positive(a.taskCost) ? a.taskCost : Infinity) - (positive(b.taskCost) ? b.taskCost : Infinity) || 0)[0] ?? null;
}

/** Releases per calendar month, for the month of `today` (YYYY-MM-DD) and the ones before it. */
export function releaseMonths(models: LabModel[], today: string, count = 12): number[] {
  const month = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
  const last = month(today), months = Array<number>(count).fill(0);
  for (const release of groupReleases(models)) {
    if (!release.date) continue;
    const slot = count - 1 - (last - month(release.date));
    if (slot >= 0 && slot < count) months[slot] += 1;
  }
  return months;
}

export function labRow(lab: Pick<LabPage, 'models'>, today: string): LabRow {
  const best = bestModel(lab.models), months = releaseMonths(lab.models, today);
  return {
    best, parts: best && modelNameParts(best.name),
    indexes: ascending(lab.models.flatMap((model) => model.index ?? [])),
    costs: ascending(lab.models.flatMap((model) => positive(model.taskCost) ? model.taskCost : [])),
    cost: best && positive(best.taskCost) ? best.taskCost : null,
    months, releases: months.reduce((sum, value) => sum + value, 0),
  };
}

/** A log scale a little wider than the costs it holds, with a tick at each power of ten inside it. */
export function costScale(values: number[]): { low: number; high: number; ticks: number[] } | null {
  const costs = values.filter((value) => value > 0);
  if (!costs.length) return null;
  const least = Math.log10(Math.min(...costs)), most = Math.log10(Math.max(...costs)), room = Math.max(0.1, (most - least) * 0.03);
  const low = least - room, high = most + room, first = Math.ceil(low);
  return { low, high, ticks: Array.from({ length: Math.floor(high) - first + 1 }, (_, step) => 10 ** (first + step)) };
}
/** Where a cost sits on that scale, 0 to 100. */
export const costPlace = (cost: number, scale: { low: number; high: number }): number =>
  Number(((Math.log10(cost) - scale.low) / (scale.high - scale.low) * 100).toFixed(1));

/** Ticks for a strip 100 wide and 8 tall. */
export const tickPath = (places: number[]): string => [...new Set(places.map((place) => Math.round(place)))].map((x) => `M${x} 0v8`).join('');
/** Twelve month bars on a strip 48 wide and 12 tall; the tallest month of any lab fills it. */
export const barPath = (months: number[], most: number): string =>
  months.map((value, index) => value ? `M${index * 4 + 1.5} 12v-${Number(Math.max(1.5, value / most * 12).toFixed(1))}` : '').join('');
