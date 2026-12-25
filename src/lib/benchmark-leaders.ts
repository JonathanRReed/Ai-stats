/** Who leads a benchmark and by how much, for the list and the head of each benchmark's page. Pure. */
import { formatScore, type BenchmarkCohort, type LeaderRow } from './benchmark-pages';
import { formatPoints } from './format-utils';
import { gapText } from './level-lead';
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

export const formatGap = ({ leader, second }: BenchmarkLead): string | null =>
  second && gapText(leader.value, second.value, leader.unit === 'percent', [formatResult(leader.value, leader.unit), formatResult(second.value, leader.unit)]);
/** The gap for the pages that set its number apart: "+1.2" and "points over GPT-6.3 Astra". */
export function gapWords(lead: BenchmarkLead | null): { gap: string; over: string } | null {
  const [gap, unit] = (lead && formatGap(lead))?.split(' ') ?? [];
  return gap ? { gap, over: `${unit ? `${unit} ` : ''}${gap === 'Tie' ? 'with' : 'over'} ${modelTitle(modelNameParts(lead!.second!.modelName))}` } : null;
}

/**
 * Every model's best score as one tick on a strip 100 wide. Percent benchmarks share a 0 to 100 scale, so a
 * column of them compares; any other unit runs from its lowest score to its highest.
 */
export function scoreField(cohort: Pick<BenchmarkCohort, 'leaderboard' | 'unit'>): { ticks: string; leader: number } | null {
  const values = cohort.leaderboard.map((row) => row.value);
  if (!values.length) return null;
  const percent = cohort.unit === 'percent';
  const low = percent ? 0 : Math.min(...values), high = percent ? 100 : Math.max(...values);
  if (high <= low) return null;
  const at = (value: number) => Math.round(Math.min(100, Math.max(0, (value - low) / (high - low) * 100)));
  const places = [...new Set(values.map(at))].sort((a, b) => a - b);
  return { ticks: places.map((x) => `M${x} 0v8`).join(''), leader: at(values[0]) };
}
