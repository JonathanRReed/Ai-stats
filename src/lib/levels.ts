/**
 * The reasoning levels a visitor can turn on and off, and the words for them. "Max reasoning" is one button for
 * TOP_LEVELS, which also have a row each in the Levels menu. No imports: small pages load this too.
 */
export const TOP_LEVELS: ReadonlySet<string> = new Set(['max', 'persistent']);

/** The rows of the menu from least effort to most, then the results whose level nobody recorded. */
export const LEVEL_ROWS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'persistent', 'unknown'] as const;
export type LevelRow = typeof LEVEL_ROWS[number];

/** A visitor's choice is the rows that are off. */
export type LevelsOff = ReadonlySet<LevelRow>;
export const DEFAULT_OFF: LevelsOff = new Set(['max', 'persistent']);
export const NONE_OFF: LevelsOff = new Set();

const known: ReadonlySet<string> = new Set(LEVEL_ROWS);
export const levelRow = (level: string | null | undefined): LevelRow => known.has(level ?? '') ? level as LevelRow : 'unknown';

/**
 * Whether a result is hidden. Its tag is its row, and for a top level also what else the model has: "max s" has a
 * lower level to show in its place, "max o" has only the other top level. A plain "max" stays, so that a model
 * measured nowhere else is not lost, until every row is off. The source of this function also runs inline in <head>
 * (max-reasoning-setting.ts), so it uses nothing from outside.
 */
export function levelOut(tag: string, off: readonly string[]): boolean {
  const [level, instead] = tag.split(' ');
  const isOff = (row: string) => off.indexOf(row) >= 0;
  if (!isOff(level)) return false;
  if (level !== 'max' && level !== 'persistent') return true;
  return off.length > 8 || instead === 's' || (instead === 'o' && !isOff(level === 'max' ? 'persistent' : 'max'));
}

/**
 * The rows a list needs so that any choice of levels can be shown from the page itself. `ordered` is every row, best
 * first, and the list shows the first `limit` groups. Whatever is off, those are among the first `limit` of some tag.
 */
export function levelPicks<T>(ordered: readonly T[], tagOf: (row: T) => string, groupOf: (row: T) => string, limit: number): T[] {
  const seen = new Map<string, Set<string>>();
  return ordered.filter((row) => {
    const tag = tagOf(row), groups = seen.get(tag) ?? new Set<string>(), group = groupOf(row);
    if (groups.size >= limit || groups.has(group)) return false;
    seen.set(tag, groups.add(group));
    return true;
  });
}

/** The rows such a list opens on: the first `limit` groups with these levels off. LEVEL_LISTS does the same in the page. */
export function levelList<T>(ordered: readonly T[], tagOf: (row: T) => string, groupOf: (row: T) => string, limit: number, off: LevelsOff = DEFAULT_OFF): T[] {
  const groups = new Set<string>(), list = [...off];
  return ordered.filter((row) => {
    if (groups.size >= limit || groups.has(groupOf(row)) || levelOut(tagOf(row), list)) return false;
    groups.add(groupOf(row));
    return true;
  });
}

/** The rows a page holds itself, in order: what such a list shows by default and with every level on ("Max reasoning"). */
export function levelOpeners<T>(ordered: readonly T[], tagOf: (row: T) => string, groupOf: (row: T) => string, limit: number): T[] {
  const need = new Set([DEFAULT_OFF, NONE_OFF].flatMap((off) => levelList(ordered, tagOf, groupOf, limit, off)));
  return ordered.filter((row) => need.has(row));
}

export const LEVEL_LABELS: Record<LevelRow, string> = {
  none: 'No reasoning', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', persistent: 'Persistent', unknown: 'Not stated',
};
export type LevelCount = { row: LevelRow; label: string; count: number };
/** One menu row for each level these results have, with how many there are. "16k thinking" states a level with no row of its own. */
export function levelCounts(levels: Iterable<string | null | undefined>): LevelCount[] {
  const counts = new Map<LevelRow, number>();
  let other = false;
  for (const level of levels) {
    const row = levelRow(level);
    counts.set(row, (counts.get(row) ?? 0) + 1);
    if (row === 'unknown' && /\d/.test(level ?? '')) other = true;
  }
  return LEVEL_ROWS.flatMap((row) => counts.has(row) ? [{ row, label: row === 'unknown' && other ? 'Other or not stated' : LEVEL_LABELS[row], count: counts.get(row)! }] : []);
}

/** Why a list is empty, for a visitor who turned levels off. LEVEL_LISTS says the same in lists that are plain HTML. */
export function levelsOffSentence(off: LevelsOff): string {
  if (off.size === LEVEL_ROWS.length) return 'Every level is off, so there is nothing to show.';
  const names = LEVEL_ROWS.filter((row) => off.has(row)).map((row) => LEVEL_LABELS[row]);
  return `Nothing is left with ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} off.`;
}
