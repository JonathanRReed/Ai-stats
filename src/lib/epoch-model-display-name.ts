import { modelNameParts } from './model-name-parts';

/**
 * Epoch AI ends a record's ID with its level ("claude-opus-4-8_high", "claude-opus-4_16K") but leaves it out of some
 * display names, so four levels of one model all read "Claude Opus 4.8". "unknown" is a missing value and adds nothing.
 */
export function withRecordedLevel(name: string, modelVersion: string): string {
  const [, level, budget] = modelVersion.match(/_(?:(none|minimal|low|medium|high|xhigh|max)|(\d+)k)$/i) ?? [];
  if ((!level && !budget) || modelNameParts(name).effort) return name;
  return `${name} (${level ?? `${budget}k thinking`})`;
}

/** Resolve a publisher display name without changing the source-native model identity. */
export function resolveEpochModelDisplayName(
  modelVersion: string,
  names: Readonly<Record<string, string>>,
): string {
  const resolved = names[modelVersion];
  const displayName = String(resolved ?? '').trim();
  return displayName || modelVersion.replace(/_/g, ' ').replace(/-/g, ' ');
}

/** Shared row projection for the initial and refreshed Epoch leaderboard renders. Levels of one model read apart. */
export function resolveEpochLeaderboardRunNames<T extends { model_version: string }>(
  runs: readonly T[],
  names: Readonly<Record<string, string>>,
): Array<T & { name: string }> {
  return runs.map(run => ({
    ...run,
    name: withRecordedLevel(resolveEpochModelDisplayName(run.model_version, names), run.model_version),
  }));
}
