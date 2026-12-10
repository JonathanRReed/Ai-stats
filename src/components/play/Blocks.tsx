import type { BlockMark } from '../../lib/daily-game';

type Props = { marks: Array<BlockMark | null>; current?: number; size?: 'sm' | 'lg' };

/**
 * The share row, drawn: a diamond for a bullseye, filled for a hit, half for a near miss, hollow for
 * a miss, faint for a step not taken. Decoration for the eye; the score beside it says the same thing in words.
 */
export default function Blocks({ marks, current, size = 'sm' }: Props) {
  return <span className={`play-blocks is-${size}`} aria-hidden="true">
    {marks.map((mark, index) => <i key={index} className={`${mark ? `is-${mark}` : 'is-todo'}${index === current ? ' is-current' : ''}`} />)}
  </span>;
}
