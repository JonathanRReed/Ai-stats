/**
 * The one fact a reveal teaches, so a miss still pays. Every fact is read off the numbers the game
 * holds; a comparison with nothing recorded behind it is never made. Claims about "nothing" and
 * "cheapest" look at every plotted record, not only at each family's strongest one.
 */
import type { GameCandidate, GameData, GamePoint } from './daily-game';
import { formatPoints } from './format-utils';
import { shownCost } from './higher-lower';

const ordinal = (value: number) => {
  const tail = value % 100 >= 11 && value % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][value % 10] ?? 'th';
  return `${value}${tail}`;
};
const EFFORT_WORDS: Record<string, string> = { none: 'without reasoning', xhigh: 'at extra high reasoning' };
const atEffort = (effort?: string) => (effort ? ` ${EFFORT_WORDS[effort] ?? `at ${effort} reasoning`}` : '');
/** The share of the pool that is slower. Only a figure near either end is worth saying. */
const STANDOUT = 0.85;

type FactData = Pick<GameData, 'axis' | 'points' | 'candidates' | 'reserve'> & { dealt?: { dots?: string[] } };
/** The day's six dots are named by the player, so no other game's fact may say what one of them scores. */
const hushed = (data: FactData, key: string): boolean => data.dealt?.dots?.includes(key) ?? false;
/** Every record that scores as high for a visibly lower cost, the nearest score first. */
function cheaperRecords(data: FactData, model: GameCandidate): GamePoint[] {
  // A record drawn at the same cost is no cheaper to a reader, whatever the hidden digits say.
  return data.points.filter((point) => point.id !== model.pointId && point.y >= model.index && point.x > 0 && point.x < model.cost && shownCost(point.x) !== shownCost(model.cost))
    // The nearest score makes the plainest comparison, and keeps one bargain from being every answer's lesson.
    .sort((a, b) => a.y - b.y || a.x - b.x);
}
const rivalIn = (data: FactData, cheaper: GamePoint[], model: GameCandidate): GamePoint | undefined => {
  const named = new Set([...data.candidates, ...(data.reserve ?? [])].map((item) => item.key));
  return cheaper.find((point) => named.has(point.family) && !hushed(data, point.family) && model.cost / point.x >= 2);
};
/** The other record a fact about `model` may print the cost of, so a game that hides costs can leave it out. */
export const factRival = (data: FactData, model: GameCandidate): GamePoint | undefined => rivalIn(data, cheaperRecords(data, model), model);

/** One sentence about `model`, the most striking one its numbers support. */
export function factFor(data: FactData, model: GameCandidate): string {
  const pool = data.candidates, unit = data.axis === 'task-cost' ? 'per task' : 'per 1M tokens';
  const others = pool.filter((item) => item.key !== model.key);
  const named = new Map([...pool, ...(data.reserve ?? [])].map((item) => [item.key, item]));
  const ahead = others.filter((item) => item.index > model.index).length;
  const level = others.filter((item) => item.index === model.index);
  if (!ahead) return level.length
    ? `${model.family} shares the highest Index here with ${level.length > 1 ? `${level.length} others` : hushed(data, level[0].key) ? 'one other model' : level[0].family}.`
    : `${model.family} has the highest Index of the ${pool.length} models here.`;

  const cheaper = cheaperRecords(data, model);
  if (!cheaper.length) return `Nothing here scores as high as ${model.family} for less.`;
  const rival = rivalIn(data, cheaper, model);
  if (rival) {
    const times = model.cost / rival.x, more = `${times >= 9.95 ? Math.round(times) : Number(times.toFixed(1))} times as much`;
    const same = formatPoints(rival.y) === formatPoints(model.index), own = rival.family === model.key;
    return `${named.get(rival.family)!.family} scores ${formatPoints(rival.y)}${atEffort(rival.effort)} for ${shownCost(rival.x)} ${unit}. `
      + `${own ? 'Its best run' : model.family} costs ${more}${same ? ' for the same score' : ` and scores ${formatPoints(model.index)}`}.`;
  }

  const timed = others.filter((item) => item.speed !== null);
  if (model.speed !== null && timed.length >= 8) {
    const slower = timed.filter((item) => item.speed! < model.speed!).length / timed.length;
    const faster = timed.filter((item) => item.speed! > model.speed!).length / timed.length;
    const pace = `${model.family} writes ${model.speed.toFixed(0)} tokens a second`;
    if (slower === 1) return `${pace}, faster than every other model here.`;
    if (faster === 1) return `${pace}, slower than every other model here.`;
    if (slower >= STANDOUT) return `${pace}, faster than ${Math.floor(slower * 100)}% of the models here.`;
    if (faster >= STANDOUT) return `${pace}, slower than ${Math.floor(faster * 100)}% of the models here.`;
  }
  const rank = `${level.length ? 'joint ' : ''}${ordinal(ahead + 1)}`;
  const lab = others.filter((item) => item.provider === model.provider);
  if (lab.length && lab.every((item) => item.index < model.index)) return `${model.family} is ${model.provider}’s highest scoring model here, ${rank} overall.`;
  return `${model.family} ranks ${rank} of ${pool.length} here on the AA Index.`;
}
