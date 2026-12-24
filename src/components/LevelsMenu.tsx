import { useLayoutEffect, type ToggleEvent } from 'react';
import { LEVEL_ROWS, TOP_LEVELS, type LevelRow } from '../lib/levels';
import { drawLevels } from '../lib/max-reasoning-setting';
import { levelStep } from '../lib/model-name';
import '../styles/levels.css';

/** `count` is null while it is not known. */
export type LevelsMenuRow = { row: LevelRow; label: string; count: number | null };
type Props = { rows: readonly LevelsMenuRow[]; onOpen?: () => void };
/** The chart's level bars: as many lit as the level's place from least effort to most. */
const bar = (index: number) => `M${index * 3} 9v${-(3 + index * 1.2)}h2v${3 + index * 1.2}z`;
const bars = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => bar(from + index)).join('');

/**
 * "Levels": one tick box for each reasoning level of what stands beside it, and the way back to the default. Max and
 * Persistent are also what the "Max reasoning" button turns on and off. MAX_BOOT, inline in <head>, runs it, in plain
 * HTML and here alike, so it works before this hydrates. React only sets which rows there are, and their numbers.
 */
export default function LevelsMenu({ rows, onOpen }: Props) {
  const here = rows.map(({ row }) => row).join(' ');
  // Boxes that were just added are ticked before anyone sees them.
  useLayoutEffect(drawLevels, [here]);
  const top = rows.filter(({ row }) => TOP_LEVELS.has(row));
  const note = `A model with no lower reasoning level still shows its ${top.map(({ label }) => label).join(' or ')} result, unless every level is off.`;
  return <details className="levels-menu" data-levels onToggle={onOpen ? (event: ToggleEvent<HTMLDetailsElement>) => { if (event.currentTarget.open) onOpen(); } : undefined}>
    <summary><span>Levels<span data-levels-off dangerouslySetInnerHTML={{ __html: '' }} suppressHydrationWarning /></span></summary>
    <div className="levels-panel" role="group" aria-label="Reasoning levels">
      {LEVEL_ROWS.flatMap((row) => rows.filter((held) => held.row === row)).map(({ row, label, count }) => {
        const step = levelStep(row);
        return [<label key={row}>
          <input type="checkbox" value={row} defaultChecked={!TOP_LEVELS.has(row)} suppressHydrationWarning />
          <span>{label}{row === 'max' ? <small>Benchmaxxed</small> : null}</span>
          {step === null ? null : <svg width="17" height="9" viewBox="0 0 17 9" aria-hidden="true"><path className="level-rest" d={bars(step, 6)} /><path d={bars(0, step)} /></svg>}
          <b data-level-count={row}>{count}</b>
        </label>, row === top.at(-1)?.row ? <p key="note">{note}</p> : null];
      })}
      <button type="button" data-levels-default aria-disabled="true" suppressHydrationWarning>Back to default</button>
    </div>
  </details>;
}
