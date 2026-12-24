import type { ModelPageMetric } from './model-pages';

/** The one source behind every row, so a section can name it once instead of on each row. */
export function sharedSource(metrics: Pick<ModelPageMetric, 'source'>[]): ModelPageMetric['source'] | null {
  const [first] = metrics;
  return first && metrics.every((metric) => metric.source === first.source) ? first.source : null;
}

/**
 * The row label inside a section that already says the source and the unit. Display only: the
 * record, its JSON and its JSON-LD keep the full label.
 */
export function receiptLabel(label: string): string {
  const short = label
    .replace(/^Artificial Analysis /, '')
    .replace(/ per 1M tokens/, '')
    .replace(/ price(?=$|,)/, '')
    .replace(/ Index$/, '')
    .replace(/ tokens per Index task$/, ' per Index task')
    .replace(/, 3:1 input to output$/, ', 3:1');
  return short.charAt(0).toUpperCase() + short.slice(1);
}
