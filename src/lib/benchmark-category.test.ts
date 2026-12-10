import { expect, test } from 'bun:test';
import { benchmarkCategory } from './benchmark-category';

test('plainly named benchmarks get their category', () => {
  expect(benchmarkCategory('FrontierMath Tier 4 (Epoch archive)')).toBe('math');
  expect(benchmarkCategory('MathArena ArXivMath overall')).toBe('math');
  expect(benchmarkCategory('SWE-bench Verified')).toBe('code');
  expect(benchmarkCategory('Terminal-Bench 4.1.0')).toBe('code');
  expect(benchmarkCategory('Vals AI Finance Agent v2.1')).toBe('agents');
  expect(benchmarkCategory('LMArena Vision style-controlled')).toBe('vision');
  expect(benchmarkCategory('ARC-AGI-2')).toBe('reasoning');
  expect(benchmarkCategory('GPQA Diamond')).toBe('knowledge');
});

test('a benchmark that mixes subjects or does not say gets none', () => {
  expect(benchmarkCategory('Artificial Analysis Intelligence Index')).toBeNull();
  expect(benchmarkCategory('LiveBench v1 2026-06-25')).toBeNull();
  expect(benchmarkCategory('WeirdML v3')).toBeNull();
  expect(benchmarkCategory('Lech Mazur Writing')).toBeNull();
});
