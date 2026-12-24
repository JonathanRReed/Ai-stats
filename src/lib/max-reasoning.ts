/**
 * Which results the "Max reasoning" button hides. Max costs the most for the least gain, so the charts open
 * without it, or any level above it. A Max result goes only when the same model has a lower effort level with the same
 * number: a model measured at Max alone keeps it, and so does one whose only other record has reasoning switched off.
 */
import { compareFamilyKey } from './compare-families';
import type { ExplorerModel } from './compare-series';
import { levelOut, levelRow, TOP_LEVELS, type LevelsOff } from './levels';
import { modelDisplayFacets } from './model-name';
import { isNoise, modelNameParts, modelTitle, runNameParts, type ModelNameParts } from './model-name-parts';

const LOWER = new Set(['minimal', 'low', 'medium', 'high', 'xhigh']);
/** One result: the model it belongs to and its level. Null when it has no number here, so it can stand in for nothing. */
export type LeveledResult = { model: string; level: string | null | undefined } | null;

export function hiddenMax<T>(rows: readonly T[], read: (row: T) => LeveledResult): Set<T> {
  const results = rows.map((row) => [row, read(row)] as const);
  const lower = new Set(results.flatMap(([, result]) => (result && LOWER.has(result.level ?? '') ? [result.model] : [])));
  return new Set(results.flatMap(([row, result]) => (result && TOP_LEVELS.has(result.level ?? '') && lower.has(result.model) ? [row] : [])));
}
export function withoutMax<T>(rows: readonly T[], read: (row: T) => LeveledResult): T[] {
  const hidden = hiddenMax(rows, read);
  return rows.filter((row) => !hidden.has(row));
}
/** Each row's tag for `levelOut`. A row that `measured` refuses can be hidden but never stands in for another. */
export function levelTags<T>(rows: readonly T[], read: (row: T) => LeveledResult, measured: (row: T) => boolean = () => true): Map<T, string> {
  const lower = new Set<string>(), top = new Set<string>();
  const results = rows.map((row) => [row, read(row)] as const);
  for (const [row, result] of results) if (result && measured(row)) {
    if (LOWER.has(result.level ?? '')) lower.add(result.model);
    else if (TOP_LEVELS.has(result.level ?? '')) top.add(`${result.model} ${result.level}`);
  }
  return new Map(results.map(([row, result]) => {
    if (!result) return [row, ''];
    const level = levelRow(result.level);
    if (!TOP_LEVELS.has(level)) return [row, level];
    return [row, lower.has(result.model) ? `${level} s` : top.has(`${result.model} ${level === 'max' ? 'persistent' : 'max'}`) ? `${level} o` : level];
  }));
}
/** The rows a visitor's levels leave. A row with no number here is left to its list. */
export function withLevels<T>(rows: readonly T[], read: (row: T) => LeveledResult, off: LevelsOff): T[] {
  const tags = levelTags(rows, read), list = [...off];
  return rows.filter((row) => !levelOut(tags.get(row)!, list));
}

/** The rows a chart leaves out at these levels. With only Max and Persistent off they are the ones `hiddenMax` names. */
export function levelsHidden<T>(rows: readonly T[], read: (row: T) => LeveledResult, measured: (row: T) => boolean, off: LevelsOff): Set<T> {
  const list = [...off];
  if (!list.length) return new Set();
  const tags = levelTags(rows, (row) => { const result = read(row); return measured(row) || !TOP_LEVELS.has(result?.level ?? '') ? result : null; }, measured);
  return new Set(rows.filter((row) => levelOut(tags.get(row)!, list)));
}

type CatalogRecord = Pick<ExplorerModel, 'source' | 'provider' | 'family' | 'current' | 'reasoning' | 'indexVersion'>;
/** Reads Artificial Analysis records. A retired record, or one scored on another index version, never stands in. */
export const catalogLevel = <T extends CatalogRecord>(measured: (model: T) => boolean) => (model: T): LeveledResult =>
  model.source === 'aa' && measured(model) ? { model: `${compareFamilyKey(model)} ${model.current} ${model.indexVersion ?? ''}`, level: model.reasoning } : null;

/** "GPT-5.6 Sol Max Effort", as LiveBench writes it. */
const WORDED = /\s+(?:thinking\s+)?(minimal|low|medium|x-?high|high|max|persistent)\s+effort$/i;
const partsLevel = ({ effort, effortStep }: ModelNameParts): string | null =>
  !effort || isNoise(effort) ? null : effortStep === 0 ? 'none' : effort.toLowerCase().replace('extra high', 'xhigh');
/** A benchmark run's model and level, read from the name it was recorded under. */
export function namedLevel(name: string): NonNullable<LeveledResult> {
  const worded = name.match(WORDED);
  if (worded) return { model: name.slice(0, worded.index).trim().toLowerCase(), level: worded[1].toLowerCase().replace('-', '') };
  const parts = modelNameParts(name);
  return { model: modelTitle(parts).toLowerCase(), level: partsLevel(parts) };
}
/** The same for a run with its settings: the level is the one `runNameParts` shows beside the name. */
export const runResult = (run: Parameters<typeof runNameParts>[0]): NonNullable<LeveledResult> =>
  WORDED.test(run.modelName) ? namedLevel(run.modelName) : { model: modelTitle(runNameParts(run)).toLowerCase(), level: partsLevel(runNameParts(run)) };

/** Publishers write a run's level after its name: "Claude Opus 5.6 · max". */
const TAIL = / · (?:extra |x-?)?(?:minimal|low|medium|high|max|persistent)$/i;
/** Reads Epoch and publisher records. The level in the name wins over the one in the run's settings. */
export const runLevel = (model: Pick<ExplorerModel, 'name' | 'reasoning'>): NonNullable<LeveledResult> => {
  const named = namedLevel(model.name.replace(TAIL, ''));
  return { model: named.model, level: named.level ?? model.reasoning };
};

type SourceRecord = { name?: string | null; company_name?: string | null; creator_name?: string | null };
/** Reads Artificial Analysis rows as the database holds them. */
export const recordLevel = <T extends SourceRecord>(measured: (model: T) => boolean) => (model: T): LeveledResult => {
  if (!measured(model)) return null;
  const { family, reasoning } = modelDisplayFacets(model.name ?? '');
  return { model: `${model.company_name ?? model.creator_name ?? ''} ${family}`, level: reasoning };
};
