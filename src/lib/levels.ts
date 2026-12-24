/**
 * The reasoning levels a visitor can turn on and off, and the words for them. The "Max reasoning" button and the Max
 * row of the Levels menu are one switch, and TOP_LEVELS says what it covers. No imports: small pages load this too.
 */
export const TOP_LEVELS: ReadonlySet<string> = new Set(['max', 'persistent']);

/** The rows of the menu from least effort to most, then the results whose level nobody recorded. */
export const LEVEL_ROWS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'unknown'] as const;
export type LevelRow = typeof LEVEL_ROWS[number];
/** Every row but Max, which has a switch, a saved choice and a part of the link of its own. */
export const OTHER_ROWS: readonly LevelRow[] = LEVEL_ROWS.filter((row) => row !== 'max');

/** What is shown: Max or not, and the other rows that are off. */
export type LevelChoice = { max: boolean; off: ReadonlySet<LevelRow> };
export const DEFAULT_LEVELS: LevelChoice = { max: false, off: new Set() };
export const EVERY_LEVEL: LevelChoice = { max: true, off: new Set() };
/** All rows off. Without this, a model measured only at Max would stay, since Max off never hides those. */
export const nothingOn = ({ max, off }: LevelChoice): boolean => !max && off.size === OTHER_ROWS.length;

const known: ReadonlySet<string> = new Set(LEVEL_ROWS);
export const levelRow = (level: string | null | undefined): LevelRow =>
  TOP_LEVELS.has(level ?? '') ? 'max' : known.has(level ?? '') ? level as LevelRow : 'unknown';

const LABELS: Record<LevelRow, string> = {
  none: 'No reasoning', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', unknown: 'Not stated',
};
export type LevelCount = { row: LevelRow; label: string; count: number };
/** One menu row for each level these results have, with how many there are. */
export function levelCounts(levels: Iterable<string | null | undefined>): LevelCount[] {
  const counts = new Map<LevelRow, number>();
  let above = false;
  for (const level of levels) {
    const row = levelRow(level);
    counts.set(row, (counts.get(row) ?? 0) + 1);
    if (row === 'max' && level !== 'max') above = true;
  }
  return LEVEL_ROWS.flatMap((row) => counts.has(row) ? [{ row, label: row === 'max' && above ? 'Max and Persistent' : LABELS[row], count: counts.get(row)! }] : []);
}

/** Why a list is empty, for a visitor who turned levels off. */
export function levelsOffSentence({ max, off }: LevelChoice): string {
  if (nothingOn({ max, off })) return 'Every level is off, so there is nothing to show.';
  const names = LEVEL_ROWS.filter((row) => row === 'max' ? !max : off.has(row)).map((row) => LABELS[row]);
  return `Nothing is left with ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} off.`;
}
