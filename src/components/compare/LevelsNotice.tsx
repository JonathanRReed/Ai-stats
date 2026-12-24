import type { MouseEvent } from 'react';
import { levelsOffSentence, type LevelsOff } from '../../lib/levels';

type Props = { off: LevelsOff; /** The numbers for these levels did not come. */ onRetry?: () => void };
/** The buttons leave with the notice, so the focus goes to the menu that brought it. */
const toMenu = (event: MouseEvent<HTMLElement>) =>
  event.currentTarget.closest('.compare-explorer')?.querySelector<HTMLElement>('.levels-menu>summary')?.focus({ preventScroll: true });
/** Stands where the chart does when the chosen levels leave nothing to draw. MAX_BOOT runs "Back to default". */
export default function LevelsNotice({ off, onRetry }: Props) {
  return <div className="comparison-plot is-scatter"><div className="plot-empty" role="status">
    <p>{onRetry ? 'The chart for your levels could not load.' : levelsOffSentence(off)}</p>
    <div className="plot-empty-actions">
      {onRetry ? <button type="button" onClick={(event) => { toMenu(event); onRetry(); }}>Try again</button> : null}
      <button type="button" data-levels-default onClick={toMenu}>Back to default</button>
    </div>
  </div></div>;
}
