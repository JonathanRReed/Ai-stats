import type { ReactNode } from 'react';
import type { BlockMark } from '../../lib/daily-game';
import Blocks from './Blocks';

const hits = (marks: Array<BlockMark | null>): number => marks.filter((mark) => mark === 'hit').length;

/** Two rows of squares, round over round: yours, then a friend's. `theirs` holds only rounds you have answered. */
export default function Versus({ mine, theirs, current, children }: { mine: Array<BlockMark | null>; theirs: BlockMark[]; current?: number; children: ReactNode }) {
  return <div className="play-versus">
    <Blocks marks={mine} current={current} size="lg" /><p>{children}</p>
    <Blocks marks={mine.map((_, round) => theirs[round] ?? null)} size="lg" />
    <p>Friend{theirs.length ? <> <b>{hits(theirs)}</b><span className="sr-only"> right</span></> : null}</p>
  </div>;
}
