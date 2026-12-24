/** Who leads a benchmark and by how much, for the list and the head of each benchmark's page. Pure. */
import { formatScore, type BenchmarkCohort, type LeaderRow } from './benchmark-pages';
import { formatPoints } from './format-utils';
import { modelNameParts, modelTitle, runNameParts, type ModelNameParts } from './model-name-parts';

export type BenchmarkLead = {
  leader: LeaderRow;
  parts: ModelNameParts;
  lab: string | null;
  /** The best entry of the next model down. Another effort level of the leader is not a rival. */
  second: LeaderRow | null;
  /** Distance to second on the benchmark's own scale, never negative. Null when nothing came second. */
  gap: number | null;
  /** The leading model's release date, YYYY-MM-DD. */
  released: string | null;
};

const LABS: Array<[lab: RegExp, model: RegExp, name: string]> = [
  [/open\s*ai/i, /^(gpt|o\d)/i, 'OpenAI'], [/anthropic/i, /^claude/i, 'Anthropic'], [/google|deepmind/i, /^(gemini|gemma|palm)/i, 'Google'],
  [/^meta\b/i, /^(llama|muse)/i, 'Meta'], [/microsoft/i, /^phi/i, 'Microsoft'], [/alibaba|qwen/i, /^qwen/i, 'Alibaba'],
  [/deepseek/i, /^deepseek/i, 'DeepSeek'], [/bytedance/i, /^doubao/i, 'ByteDance'],
];
/** One spelling per lab. A run with no lab takes it from a family name only that lab uses. */
export function leadingLab(lab: string | null, model: string): string | null {
  const recorded = lab?.trim();
  if (recorded) return LABS.find(([pattern]) => pattern.test(recorded))?.[2] ?? recorded;
  return LABS.find(([, pattern]) => pattern.test(model))?.[2] ?? null;
}

/** The model without its lab's prefix, effort level or punctuation: "openai/gpt-6-astra" is "GPT-6 Astra (max)". */
export const modelIdentity = (name: string) => modelTitle(modelNameParts(name)).toLowerCase().replace(/^[a-z-]+\//, '').replace(/[^a-z0-9.+]+/g, ' ').trim();

export function benchmarkLead(cohort: Pick<BenchmarkCohort, 'leaderboard'> | undefined): BenchmarkLead | null {
  const leader = cohort?.leaderboard[0];
  if (!leader) return null;
  const own = modelIdentity(leader.modelName);
  const second = cohort.leaderboard.find((row) => modelIdentity(row.modelName) !== own) ?? null;
  return {
    leader, second, parts: runNameParts(leader), lab: leadingLab(leader.lab, leader.modelName),
    gap: second && Math.abs(leader.value - second.value),
    released: leader.releaseDate && Number.isFinite(Date.parse(leader.releaseDate)) ? leader.releaseDate.slice(0, 10) : null,
  };
}

/** Index points at the precision Artificial Analysis publishes (65, not 65.0); every other unit as its page prints it. */
export const formatResult = (value: number, unit: LeaderRow['unit']): string => unit === 'points' ? formatPoints(value) : formatScore(value, unit);

/** "+1.2 pp", "+36", "Tie", or "<0.1 pp" when the two differ but print the same score. Also runs in the page from its own source (benchmark-level-leads.ts). */
export function gapText(leader: number, second: number, unit: LeaderRow['unit'], print: (value: number) => string): string {
  // Nine digits, as the page's own data has them, so a gap that ends in a half rounds the same in both places.
  leader = Number(leader.toPrecision(9)); second = Number(second.toPrecision(9));
  if (leader === second) return 'Tie';
  const digits = (value: number) => print(value).replace(/%$/, '').split('.')[1]?.length ?? 0;
  // The gap is printed no finer than the scores it comes from, and no coarser than it takes to show it.
  const places = Math.max(digits(leader), digits(second)), text = Math.abs(leader - second).toFixed(places);
  const shown = print(leader) === print(second) || Number(text) === 0 ? `<${(10 ** -places).toFixed(places)}`
    : `+${new Intl.NumberFormat('en-US', { maximumFractionDigits: places }).format(Number(text))}`;
  return unit === 'percent' ? `${shown} pp` : shown;
}
export const formatGap = ({ leader, second }: BenchmarkLead): string | null =>
  second && gapText(leader.value, second.value, leader.unit, (value) => formatResult(value, leader.unit));
