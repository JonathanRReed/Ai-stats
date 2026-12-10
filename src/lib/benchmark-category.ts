/**
 * What a benchmark mostly tests, read from its name. Only names that say so plainly are listed,
 * and a benchmark that mixes subjects, or is not listed, gets no category.
 */
export type BenchmarkCategory = 'math' | 'code' | 'reasoning' | 'knowledge' | 'agents' | 'vision';

export const CATEGORY_LABELS: Record<BenchmarkCategory, string> = {
  math: 'Math', code: 'Code', reasoning: 'Reasoning', knowledge: 'Knowledge', agents: 'Agents', vision: 'Vision',
};

const RULES: Array<[RegExp, BenchmarkCategory]> = [
  [/frontier\s?math|\bmath\b|matharena|gsm8k|aime|proofbench/i, 'math'],
  [/swe-?bench|deepswe|frontierswe|terminal-?bench|aider|scicode|webdev|cursorbench|vibe code|frontiercode|mirrorcode|algotune|ale bench|^gso$/i, 'code'],
  [/osworld|agent|vending|remote labor|time horizons|balrog|spireclimb|deepresearch/i, 'agents'],
  [/video-mme|vision|spatialviz|mindcube|blueprint|vpct|geobench/i, 'vision'],
  [/arc-agi|simplebench|puzzles|enigma|big-bench hard|\bnli\b|chess|gobench|winogrande|hellaswag|piqa|commonsenseqa|boolq/i, 'reasoning'],
  [/gpqa|mmlu|^hle$|simpleqa|triviaqa|openbookqa|scienceqa|arc-ai2/i, 'knowledge'],
];

export function benchmarkCategory(name: string): BenchmarkCategory | null {
  return RULES.find(([pattern]) => pattern.test(name))?.[1] ?? null;
}
