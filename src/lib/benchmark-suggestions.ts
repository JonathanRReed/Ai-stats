import {epochConditionKey,type EpochObservation} from './epoch-observations';
import {DEFAULT_OFF,type LevelRow,levelCounts,type LevelCount,levelRow,type LevelsOff} from './levels';
import {levelsHidden,runLevel} from './max-reasoning';

type CatalogRecord = {
  id: string;
  source?: string;
  sourceModelId?: string;
  current?: boolean | null;
};
type RankedObservation = Pick<EpochObservation, 'modelVersion' | 'value'> &
  Partial<Pick<EpochObservation, 'sourceKey' | 'unit' | 'evaluationDate' | 'id'>>;

const sourceIdentity = (row: RankedObservation) =>
  `${row.sourceKey && row.sourceKey !== 'epoch-ai' ? 'publisher' : 'epoch'}:${row.modelVersion}`;

/** Rank one score and condition cohort while keeping publisher records distinct from Epoch identities. */
export function rankedBenchmarkModels(
  catalog: CatalogRecord[],
  observations: RankedObservation[],
  limit = 8,
  higherIsBetter = true,
): string[] {
  const latest = new Map<string, RankedObservation>();
  const timestamp = (row: RankedObservation) => {
    const time = Date.parse(row.evaluationDate ?? '');
    return Number.isFinite(time) ? time : -Infinity;
  };
  for (const row of observations) {
    if (typeof row.value !== 'number' || !Number.isFinite(row.value)) continue;
    const key = sourceIdentity(row);
    const previous = latest.get(key);
    if (!previous || timestamp(row) > timestamp(previous) ||
      (timestamp(row) === timestamp(previous) && (row.id ?? '').localeCompare(previous.id ?? '') < 0)) {
      latest.set(key, row);
    }
  }
  const score = (row: RankedObservation) => row.value! * (row.unit === 'fraction' ? 100 : 1);
  return catalog
    .filter(model => model.current !== false && latest.has(`${model.source}:${model.sourceModelId}`))
    .map(model => ({model, value: score(latest.get(`${model.source}:${model.sourceModelId}`)!)}))
    .sort((a, b) => (higherIsBetter ? -1 : 1) * (a.value - b.value) || a.model.id.localeCompare(b.model.id))
    .slice(0, Math.max(0, Math.floor(limit)))
    .map(({model}) => model.id);
}

type LeveledRecord = CatalogRecord & {name?: string; reasoning?: string};
/** The level of an Epoch or publisher record, as its name states it. */
export const recordRow = (model: LeveledRecord): LevelRow => levelRow(runLevel({name: model.name ?? '', reasoning: model.reasoning}).level);
const measuredIn = (observations: RankedObservation[]) => {
  const measured = new Set(observations.filter(row => typeof row.value === 'number' && Number.isFinite(row.value)).map(sourceIdentity));
  return (model: LeveledRecord) => measured.has(`${model.source}:${model.sourceModelId}`);
};
/** The runs of one benchmark that stay off its chart at these levels, by catalog id. */
export function hiddenRuns(catalog: LeveledRecord[], observations: RankedObservation[], off: LevelsOff = DEFAULT_OFF): Set<string> {
  const measured = measuredIn(observations);
  const hidden = levelsHidden(catalog, model => measured(model) ? runLevel({name: model.name ?? '', reasoning: model.reasoning}) : null, () => true, off);
  return new Set([...hidden].map(model => model.id));
}
/** The menu's rows for one benchmark: how many of its current records are at each level. */
export const runLevels = (catalog: LeveledRecord[], observations: RankedObservation[]): LevelCount[] =>
  levelCounts(catalog.filter(model => model.current !== false).filter(measuredIn(observations)).map(model => runLevel({name: model.name ?? '', reasoning: model.reasoning}).level));

export function benchmarkConditionKey(row: Pick<EpochObservation, 'conditions' | 'sourceKey'>): string {
  return epochConditionKey(row.conditions, row.sourceKey);
}

/** Choose the best-covered represented setting; never rank across incompatible harnesses. */
export function mostCoveredBenchmarkCondition(
  catalog: CatalogRecord[],
  observations: EpochObservation[],
): string | null {
  const groups = new Map<string, EpochObservation[]>();
  for (const row of observations) {
    const key = benchmarkConditionKey(row);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups]
    .map(([key, rows]) => ({key, count: rankedBenchmarkModels(catalog, rows, catalog.length).length}))
    .filter(group => group.count > 0)
    .sort((a, b) => b.count - a.count ||
      Number(a.key === 'unknown') - Number(b.key === 'unknown') || a.key.localeCompare(b.key))[0]?.key ?? null;
}
