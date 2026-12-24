/** How long an input a model takes, from the two sources that state it. Pure. */
import type { ModelPageMetric } from './model-pages';

export type ContextReading = { value: number; sources: ModelPageMetric['source'][] };
const KEYS = ['aa_context_window', 'openrouter_context_length'];

/** One reading when the sources agree, naming both. One each when they don't. None when neither states a length. */
export function contextReadings(metrics: Pick<ModelPageMetric, 'key' | 'value' | 'source'>[]): ContextReading[] {
  const readings: ContextReading[] = [];
  for (const { key, value, source } of metrics) {
    if (!KEYS.includes(key) || value === null) continue;
    const same = readings.find((reading) => reading.value === value);
    if (same) same.sources.push(source); else readings.push({ value, sources: [source] });
  }
  return readings;
}
