/** The end of a hand: every price face up, the odds each call faced, and the best hand the budget could have bought beside yours. */
import type { CSSProperties, ReactNode } from 'react';
import { bestHand, budgetLabel, callLine, costliestCall, dollars, effortLabel, handCalls, handPercent, handPoints, ifStopped, isBust, spentCents, takenCards, wouldHaveFit, type BudgetCard, type BudgetHand } from '../../lib/budget-game';
import { formatIndex, labStyle } from './play-utils';
import { useCountUp } from './use-play';

/** Index points as a bar: each card's share of the best total, in its lab's colour. */
function Stack({ cards, of }: { cards: BudgetCard[]; of: number }) {
  return <span className="bud-stack" aria-hidden="true">
    {cards.map((card) => <i key={card.id} style={{ ...labStyle(card.family, card.lab), width: `${(card.index / of) * 100}%` }} />)}
  </span>;
}

type Props = { hand: BudgetHand; fresh?: boolean; paths: ReadonlyMap<string, string | null>; children?: ReactNode };
export default function BudgetRecap({ hand, fresh = false, paths, children }: Props) {
  const best = bestHand(hand.cards, hand.budget), mine = takenCards(hand), bust = isBust(hand), percent = handPercent(hand);
  const shown = Math.round(useCountUp(percent, fresh));
  const bestCards = best.picks.map((index) => hand.cards[index]);
  const fitting = wouldHaveFit(hand), stopped = ifStopped(hand);
  const calls = handCalls(hand), costliest = costliestCall(hand)?.index;
  const rows = hand.cards.map((card, index) => ({ card, call: calls[index], costly: index === costliest, taken: hand.moves[index] === 'take', best: best.picks.includes(index) }))
    .sort((a, b) => a.card.cents - b.card.cents || b.card.index - a.card.index);

  return <div className={`bud-recap${fresh ? ' is-fresh' : ''}`}>
    <div className="bud-verdict">
      <p className={`bud-score${bust ? ' is-bust' : percent === 100 ? ' is-perfect' : ''}`}>
        {bust ? <><strong>Bust</strong> scores 0</> : <><strong>{shown}%</strong> {percent === 100 ? 'the best hand' : 'of the best hand'}</>}
      </p>
      {fitting ? <p className="bud-lesson">{fitting.family}{fitting.effort ? ` (${effortLabel(fitting.effort).toLowerCase()})` : ''} at {dollars(fitting.cents)} would have fit.</p>
        : stopped ? <p className="bud-lesson">Stopping at {stopped.points} would have scored {stopped.percent}%.</p> : null}
      <dl className="bud-versus">
        <div className={bust ? 'is-void' : undefined}><dt>You</dt><dd><Stack cards={mine} of={Math.max(best.points, handPoints(mine))} /><b>{handPoints(mine)}</b><span>{dollars(spentCents(hand))}</span></dd></div>
        <div><dt>Best</dt><dd><Stack cards={bestCards} of={Math.max(best.points, handPoints(mine))} /><b>{best.points}</b><span>{dollars(best.cents)}</span></dd></div>
      </dl>
    </div>
    {children}
    <table className="bud-table">
      <caption className="sr-only">Every card in the hand with a {budgetLabel(hand.budget)} budget, cheapest first</caption>
      <thead><tr><th scope="col">You</th><th scope="col">Best</th><th scope="col" className="is-name">Model</th><th scope="col">Index</th><th scope="col">Per task</th></tr></thead>
      {rows.map(({ card, call, costly, taken, best: inBest }, order) => {
        const path = paths.get(card.key);
        return <tbody key={card.id} style={{ ...labStyle(card.family, card.lab), '--order': order } as CSSProperties}>
          <tr>
            <td><i className={`bud-pick${taken ? ' is-on' : ''}${taken && bust ? ' is-void' : ''}`} aria-hidden="true" /><span className="sr-only">{taken ? 'Taken' : 'No'}</span></td>
            <td><i className={`bud-pick is-best${inBest ? ' is-on' : ''}`} aria-hidden="true" /><span className="sr-only">{inBest ? 'Yes' : 'No'}</span></td>
            <th scope="row" className="is-name">{path ? <a className="play-lab-name" href={path}>{card.family}</a> : <span className="play-lab-name">{card.family}</span>}{card.effort ? <small>{effortLabel(card.effort)}</small> : null}</th>
            <td>{formatIndex(card.index)}</td>
            <td>{dollars(card.cents)}</td>
          </tr>
          {call ? <tr className={`bud-call${costly ? ' is-costly' : ''}`}>
            <td colSpan={2}>{costly ? <>Costliest<span className="sr-only"> decision</span></> : null}</td>
            <td colSpan={3}><span className="sr-only">Your call on {card.family}: </span>{callLine(call)}</td>
          </tr> : null}
        </tbody>;
      })}
    </table>
  </div>;
}
