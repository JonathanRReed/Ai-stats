import { reasoningRank } from './model-name';

/** One effort level of a model, with the score and the cost per task it is shown by. */
export type Level = { score: number | null | undefined; cost: number | null | undefined; level?: string };

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** A cost of zero sits beside real token use, so it is unreported, not free. */
const priced = (value: unknown): number => finite(value) && value > 0 ? value : Infinity;
/** Infinity stands for a missing value, and two of them are equal. */
const rising = (a: number, b: number) => a === b ? 0 : a - b;

/** The cost Artificial Analysis records per Index task, read from a database row. */
export function recordedTaskCost(row: { source_metadata?: unknown }): number | null {
  const cost = (row.source_metadata as { index_cost?: { cost_per_task?: { total_cost?: unknown } | null } | null } | null | undefined)?.index_cost?.cost_per_task?.total_cost;
  return finite(cost) ? cost : null;
}

/**
 * Sorts the level that stands for a model to the front, wherever one level is shown for all of them: the best score,
 * and on a tied score the cheaper level, so a model never has two prices on one page. A level with no recorded cost
 * comes after one that has it; with no costs at all, the lower level goes first.
 */
export const standsFirst = (a: Level, b: Level): number =>
  rising(finite(a.score) ? -a.score : Infinity, finite(b.score) ? -b.score : Infinity) || rising(priced(a.cost), priced(b.cost)) || reasoningRank(a.level) - reasoningRank(b.level);
