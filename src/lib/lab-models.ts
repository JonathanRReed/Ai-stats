/** A lab's rows gathered into one entry per model. Pure. */
import type { ModelRow } from './model-list';
import { modelTitle } from './model-name-parts';

export type LabModelGroup = { name: string; lead: ModelRow; levels: ModelRow[] };

/** `rows` come best first, so the first row of a model is the one to show for it. Its levels run from the least effort to the most. */
export function groupLabModels(rows: ModelRow[]): LabModelGroup[] {
  const groups = new Map<string, ModelRow[]>();
  for (const row of rows) {
    const name = modelTitle(row.parts);
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return [...groups].map(([name, own]) => ({
    name, lead: own[0],
    levels: [...own].sort((a, b) => (a.parts.effortStep ?? -1) - (b.parts.effortStep ?? -1) || a.name.localeCompare(b.name, 'en', { numeric: true })),
  }));
}
