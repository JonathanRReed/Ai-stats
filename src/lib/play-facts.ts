/**
 * The one fact a reveal teaches, so a miss still pays. Every fact is read off the game's own pool;
 * a comparison with nothing recorded behind it is never made.
 */
import type { GameAxis, GameCandidate } from './daily-game';

const ordinal = (value: number) => {
  const tail = value % 100 >= 11 && value % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][value % 10] ?? 'th';
  return `${value}${tail}`;
};
const times = (ratio: number) => (ratio >= 10 ? Math.round(ratio).toString() : ratio.toFixed(1).replace(/\.0$/, ''));
/** The share of the pool that is slower. Only a figure near either end is worth saying. */
const STANDOUT = 0.85;

/** One sentence about `model`, the most striking one its numbers support. */
export function factFor(pool: GameCandidate[], model: GameCandidate, axis: GameAxis): string {
  const unit = axis === 'task-cost' ? 'a task' : 'per 1M tokens';
  const others = pool.filter((item) => item.key !== model.key);
  const asGood = others.filter((item) => item.index >= model.index && item.cost > 0).sort((a, b) => a.cost - b.cost || b.index - a.index);
  const cheapest = asGood[0];
  const rank = 1 + others.filter((item) => item.index > model.index).length;
  if (rank === 1) return `${model.family} has the highest Index of the ${pool.length} models here.`;
  if (!cheapest || cheapest.cost >= model.cost) return `Nothing here scores as high as ${model.family} for less ${unit}.`;
  if (model.cost / cheapest.cost >= 2) return `${cheapest.family} scores as high as ${model.family} and costs ${times(model.cost / cheapest.cost)} times less ${unit}.`;

  const timed = others.filter((item) => item.speed !== null);
  if (model.speed !== null && timed.length >= 8) {
    const slower = timed.filter((item) => item.speed! < model.speed!).length / timed.length;
    if (slower >= STANDOUT) return `${model.family} writes ${model.speed.toFixed(0)} tokens a second, faster than ${Math.round(slower * 100)}% of the models here.`;
    if (slower <= 1 - STANDOUT) return `${model.family} writes ${model.speed.toFixed(0)} tokens a second, slower than ${Math.round((1 - slower) * 100)}% of the models here.`;
  }
  const lab = pool.filter((item) => item.provider === model.provider);
  if (lab.length > 1 && lab.every((item) => item.key === model.key || item.index <= model.index)) return `${model.family} is ${model.provider}’s highest scoring model here, ${ordinal(rank)} overall.`;
  return `${model.family} ranks ${ordinal(rank)} of ${pool.length} here on the AA Index.`;
}
