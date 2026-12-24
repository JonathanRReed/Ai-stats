/**
 * Values Artificial Analysis shows on its public pages and leaves out of its free API, read once a day
 * into public/data/aa-pages.json. They join the API's models by the publisher's own ID, never by name.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export type AaPageRecord = {
  id: string; name: string;
  contextWindowTokens: number | null; openWeights: boolean | null; parametersBillions: number | null;
  /** Averages over the tasks of the Intelligence Index, at this model's reasoning level. */
  secondsPerTask: number | null; inputTokensPerTask: number | null; outputTokensPerTask: number | null; reasoningTokensPerTask: number | null;
};
export type AaPagesSnapshot = { fetchedAt: string; sourceUrls: string[]; records: AaPageRecord[] };
export type AaPageFields = {
  context_window?: number | null; open_weights?: boolean | null; parameters_billions?: number | null;
  aa_task_seconds?: number | null; aa_task_input_tokens?: number | null; aa_task_output_tokens?: number | null; aa_task_reasoning_tokens?: number | null;
};

const measured = (value: unknown): boolean => value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0);
const NUMBERS = ['contextWindowTokens', 'parametersBillions', 'secondsPerTask', 'inputTokensPerTask', 'outputTokensPerTask', 'reasoningTokensPerTask'] as const;

export function parseAaPages(value: unknown): AaPagesSnapshot | null {
  const data = value as (AaPagesSnapshot & { schemaVersion?: number }) | null;
  if (data?.schemaVersion !== 1 || !Number.isFinite(Date.parse(data.fetchedAt)) || !Array.isArray(data.records)) return null;
  const valid = data.records.every((row) => typeof row?.id === 'string' && typeof row.name === 'string'
    && (row.openWeights === null || typeof row.openWeights === 'boolean') && NUMBERS.every((key) => measured(row[key])));
  return valid && new Set(data.records.map((row) => row.id)).size === data.records.length ? data : null;
}

/** The models with their page values added. A model the pages don't list is returned as it was. */
export function attachAaPages<T extends { id: string }>(models: T[], snapshot: AaPagesSnapshot | null): Array<T & AaPageFields> {
  const byId = new Map(snapshot?.records.map((row) => [row.id, row]));
  return models.map((model) => {
    const row = byId.get(model.id);
    return row ? {
      ...model, context_window: row.contextWindowTokens, open_weights: row.openWeights, parameters_billions: row.parametersBillions,
      aa_task_seconds: row.secondsPerTask, aa_task_input_tokens: row.inputTokensPerTask,
      aa_task_output_tokens: row.outputTokensPerTask, aa_task_reasoning_tokens: row.reasoningTokensPerTask,
    } : model;
  });
}

export async function getAaPages(): Promise<AaPagesSnapshot | null> {
  try { return parseAaPages(JSON.parse(await readFile(path.join(process.cwd(), 'public/data/aa-pages.json'), 'utf8'))); } catch { return null; }
}
