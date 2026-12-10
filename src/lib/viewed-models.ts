/** Model pages opened in this browser, newest first. Paths only, so names and scores are never stale. */
export const VIEWED_MODELS_KEY = 'aistats:viewed-models';
export const VIEWED_MODELS_MAX = 5;

export function parseViewedModels(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string' && item.startsWith('/models/')).slice(0, VIEWED_MODELS_MAX)
      : [];
  } catch { return []; }
}

export const addViewedModel = (list: string[], path: string): string[] =>
  [path, ...list.filter((item) => item !== path)].slice(0, VIEWED_MODELS_MAX);

/** Storage can be blocked or full; the site works the same without it. */
export function readViewedModels(): string[] {
  try { return parseViewedModels(window.localStorage.getItem(VIEWED_MODELS_KEY)); } catch { return []; }
}
export function rememberModel(path: string): void {
  try { window.localStorage.setItem(VIEWED_MODELS_KEY, JSON.stringify(addViewedModel(readViewedModels(), path))); } catch { /* storage unavailable */ }
}
/** Saves an empty list, so the palette shows no history. */
export function forgetViewedModels(): void {
  try { window.localStorage.setItem(VIEWED_MODELS_KEY, '[]'); } catch { /* storage unavailable */ }
}
