import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { candidatesByKey } from '../../lib/daily-deals';
import {
  checkDots, dealDots, DOT_CHECKS, DOT_COUNT, dotsOver, dotsSolved, emptyDotsStats, isDotsStats, newDots, putName, recordDotsDay, rightIn, SPACING, triedAt, type DotsPlay, type DotsStats,
} from '../../lib/daily-dots';
import { AXIS_LABELS, puzzleNumber, type GameCandidate, type GameData } from '../../lib/daily-game';
import { dailyResultText, dotsStatus } from '../../lib/daily-set';
import Blocks from './Blocks';
import FactLine from './FactLine';
import GameChart from './GameChart';
import ResultActions, { type NextDaily, type SetEnd } from './ResultActions';
import { loadDots } from './day-state';
import { feel } from './juice';
import { daySlot, formatIndex, formatMoney, labStyle, readDay, readJson, writeStore } from './play-utils';
import { dailyPicture } from './share-picture';
import { showRound } from './use-play';

type Held = { name: string } | { dot: number } | null;
const TITLE = 'Match six names to six dots';
const checksLeft = (count: number) => `${count} ${count === 1 ? 'check' : 'checks'} left`;

/** What a count proves. Six names on six dots can't have exactly one wrong, so four right means two are swapped. */
function lesson(right: number): string {
  if (right === DOT_COUNT - 2) return 'Two names are swapped.';
  return right ? `${DOT_COUNT - right} names are on the wrong dot.` : 'Every name has to move.';
}

/** The boxes for the server HTML: the grey dots and every control, with the day's own names left blank. */
export const DotsFrame = ({ data }: { data: GameData }) => <div className="play-game is-dots">
  <div className="play-stage">
    <GameChart domain={data.points} background={data.points} marks={[]} axis={data.axis} indexVersion={data.indexVersion} label="Today’s dots are loading." />
    <p className="play-chart-note">{'\u00a0'}</p>
  </div>
  <div className="play-side">
    <div className="play-round-head"><h2>{TITLE}</h2><Blocks marks={Array.from({ length: DOT_CHECKS }, () => null)} current={0} size="lg" /></div>
    <p className="dots-line">Pick a name, then its dot.</p>
    <ol className="dots-slots">{Array.from({ length: DOT_COUNT }, (_, dot) => <li key={dot}><button type="button"><i className="dots-number">{dot + 1}</i><span><b>?</b><small>{'\u00a0'}</small></span></button></li>)}</ol>
    <div className="dots-hand"><div className="dots-names">{Array.from({ length: DOT_COUNT }, (_, name) => <button key={name} type="button">{'\u00a0'}</button>)}</div></div>
  </div>
</div>;

type BoardProps = {
  data: GameData;
  play: DotsPlay;
  /** `checked` is true when the change spent a check. */
  onChange: (play: DotsPlay, checked: boolean) => void;
  title: string;
  aside?: ReactNode;
  active: boolean;
  /** Focus the heading when the board opens in place of a finished one. */
  takeFocus: boolean;
  /** What stands under the result: the actions, and any stats. */
  ending: (right: number) => ReactNode;
  stats?: ReactNode;
};

/** One six: numbered dots on the chart, the same dots as a list, and the names. */
function DotsBoard({ data, play, onChange, title, aside, active, takeFocus, ending, stats }: BoardProps) {
  const byKey = useMemo(() => candidatesByKey(data), [data]);
  const [held, setHeld] = useState<Held>(null);
  const [message, setMessage] = useState('');
  /** Checks made while this board is on screen, so a reload doesn't replay the last one. */
  const [fresh, setFresh] = useState(false);
  const count = useRef<HTMLElement>(null), total = useRef<HTMLHeadingElement>(null), heading = useRef<HTMLHeadingElement>(null), slots = useRef<HTMLOListElement>(null);
  const over = dotsOver(play), last = play.checks.at(-1) ?? null, right = last ? rightIn(play.keys, last) : 0;
  const [chosen, setChosen] = useState<number | null>(null);

  const models = play.keys.map((key) => byKey.get(key));
  // By name, so the order of the list says nothing about the dots.
  const names = play.keys.flatMap((key) => byKey.get(key) ?? []).sort((a, b) => a.family.localeCompare(b.family));
  const familyOf = (key: string | null) => (key ? byKey.get(key)?.family ?? key : null);
  const full = !play.placed.includes(null), tried = triedAt(play), left = DOT_CHECKS - play.checks.length;
  const axis = AXIS_LABELS[data.axis];

  useEffect(() => { if (takeFocus) heading.current?.focus({ preventScroll: true }); }, [takeFocus]);
  // The answer to a check: the count lands, sized by how near it came.
  useEffect(() => {
    if (!fresh || !play.checks.length) return;
    if (over) total.current?.focus({ preventScroll: true });
    feel(right === DOT_COUNT ? (play.checks.length === 1 ? 'large' : 'medium') : right === DOT_COUNT - 2 ? 'medium' : right * 2 >= DOT_COUNT ? 'small' : 'miss', over ? total.current : count.current);
  }, [fresh, over, right, play.checks.length]);

  const put = (name: string, dot: number) => {
    const next = putName(play, name, dot);
    // The pressed name leaves the list, so focus follows it to its dot.
    if ((document.activeElement as HTMLElement | null)?.closest('.dots-names')) slots.current?.querySelectorAll('button')[dot]?.focus({ preventScroll: true });
    setHeld(null);
    setMessage(`${familyOf(name)} is on dot ${dot + 1}.${next.placed.includes(null) ? '' : ' All six are placed.'}`);
    onChange(next, false);
  };
  const tapName = (key: string) => {
    if (held && 'dot' in held) put(key, held.dot);
    else setHeld(held && held.name === key ? null : { name: key });
  };
  const tapDot = (dot: number) => {
    if (over) { setChosen(dot); return; }
    if (held && 'name' in held) { put(held.name, dot); return; }
    const from = held ? play.placed[held.dot] : null;
    if (held && held.dot === dot) setHeld(null);
    else if (from) put(from, dot);
    else setHeld({ dot });
  };
  const check = () => {
    const next = checkDots(play);
    if (next === play) return;
    const got = rightIn(next.keys, next.checks.at(-1)!);
    setHeld(null);
    setFresh(true);
    setMessage(`${got} of ${DOT_COUNT} right. ${dotsOver(next) ? 'The dots are named.' : `${lesson(got)} ${checksLeft(DOT_CHECKS - next.checks.length)}.`}`);
    onChange(next, true);
  };

  // 1 to 6 press that dot, and Escape puts down what is held.
  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat || (event.target as HTMLElement | null)?.closest('input, select, textarea, [role="dialog"]')) return;
    const dot = Number(event.key) - 1;
    if (event.key === 'Escape') setHeld(null);
    else if (Number.isInteger(dot) && dot >= 0 && dot < DOT_COUNT) tapDot(dot);
  };
  useEffect(() => {
    if (!active) return;
    const listen = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [active]);

  const wrong = last ? play.keys.findIndex((key, dot) => last[dot] !== key) : -1;
  const shown = chosen ?? Math.max(0, wrong), shownModel = over ? models[shown] : undefined;
  const heldDot = held && 'dot' in held ? held.dot : null, heldName = held && 'name' in held ? held.name : null;
  const drawn = new Set(models.map((model) => model?.pointId));
  const chart = <GameChart domain={data.points} background={data.points.filter((point) => !drawn.has(point.id))} axis={data.axis} indexVersion={data.indexVersion}
    label={`${data.points.length} models plotted by ${axis.short} and AA Intelligence Index. ${over ? 'Six dots are named' : 'Six dots are numbered from the cheapest to the costliest'}: ${models.map((model, dot) => (model ? `${dot + 1} at Index ${formatIndex(model.index)}, ${formatMoney(model.cost)}${over ? `, ${model.family}` : ''}` : '')).filter(Boolean).join('; ')}.`}
    onPickSlot={(id) => tapDot(play.keys.indexOf(id))}
    marks={models.flatMap((model, dot) => (model ? [{
      id: model.key, x: model.cost, y: model.index, tone: 'slot' as const, number: dot + 1, picked: over ? dot === shown : dot === heldDot,
      label: (over ? model.family : familyOf(play.placed[dot])) ?? undefined, lab: over ? { ...labStyle(model.family, model.provider), '--turn': dot } as CSSProperties : undefined,
    }] : []))} />;

  const note = <p className="play-chart-note">Dot 1 costs the least {axis.unit}, dot {DOT_COUNT} the most.</p>;

  if (over && last) {
    return <div className={`play-game is-dots is-total${fresh ? ' is-fresh' : ''}`}>
      <div className="play-stage">{chart}{note}</div>
      <div className="play-side">
        <div className="play-round-head">
          <h2 className="play-game-name" data-game="dots">{title}</h2>
          {aside ?? <Blocks marks={dotsStatus(play).marks} size="lg" />}
        </div>
        <section className="play-brief">
          <h3 ref={total} tabIndex={-1} className={`play-total${dotsSolved(play) && play.checks.length === 1 ? ' is-perfect' : ''}`}><span className="play-num">{right}</span> <small>of {DOT_COUNT} right {dotsSolved(play) ? 'in' : 'after'} {play.checks.length} {play.checks.length === 1 ? 'check' : 'checks'}</small></h3>
        </section>
        {ending(right)}
        <ol className="play-rounds dots-answers" aria-label="The six dots, named">
          {models.map((model, dot) => (model ? <li key={model.key}>
            <button type="button" aria-pressed={dot === shown} onClick={() => setChosen(dot)}>
              <i className="dots-number" style={labStyle(model.family, model.provider)}>{dot + 1}</i>
              <span><span className="play-lab-name" style={labStyle(model.family, model.provider)}>{model.family}</span>
                {last[dot] === model.key ? null : <small>you put {familyOf(last[dot])}</small>}</span>
              <small>{formatIndex(model.index)} at {formatMoney(model.cost)}</small>
              <Blocks marks={[last[dot] === model.key ? 'hit' : 'miss']} /><span className="sr-only">{last[dot] === model.key ? 'right' : 'wrong'}</span>
            </button>
          </li> : null))}
        </ol>
        {shownModel ? <FactLine data={data} model={shownModel} /> : null}
        {stats}
        <p className="sr-only" role="status">{message}</p>
      </div>
    </div>;
  }

  const settled = held === null && last !== null && tried === play.checks.length - 1;
  const line = heldName ? <>Which dot is {familyOf(heldName)}?</>
    : heldDot !== null ? (play.placed[heldDot] ? <>Pick a dot to swap {familyOf(play.placed[heldDot])} with.</> : <>Which name is dot {heldDot + 1}?</>)
    : settled ? <><strong ref={count}><span className="play-num">{right}</span> of {DOT_COUNT} right.</strong> {lesson(right)}</>
    : tried >= 0 ? <>You checked this one: {rightIn(play.keys, play.checks[tried])} of {DOT_COUNT} right.</>
    : full ? <>All six are placed. Check them, or swap two.</>
    : play.placed.some(Boolean) ? <>{play.placed.filter((name) => name === null).length} to go.</>
    : <>Pick a name, then its dot.</>;

  return <div className="play-game is-dots">
    <div className="play-stage">{chart}{note}</div>
    <div className="play-side">
      <div className="play-round-head">
        <h2 ref={heading} tabIndex={-1}>{title}</h2>
        {aside ?? <Blocks marks={dotsStatus(play).marks} current={play.checks.length} size="lg" />}
      </div>
      <p className="dots-line">{line}</p>
      <p className="sr-only" role="status">{message}</p>
      <ol ref={slots} className={`dots-slots${heldName ? ' is-open' : ''}`} aria-label="The six dots">
        {models.map((model, dot) => {
          const name = familyOf(play.placed[dot]), values = model ? `Index ${formatIndex(model.index)}, ${formatMoney(model.cost)}` : '';
          return <li key={play.keys[dot]}>
            <button type="button" aria-pressed={heldDot === dot} aria-label={`Dot ${dot + 1}, ${values} ${axis.unit}: ${name ?? 'no name yet'}`} className={name ? 'is-named' : undefined} onClick={() => tapDot(dot)}>
              <i className="dots-number">{dot + 1}</i><span><b>{name ?? '?'}</b><small>{values}</small></span>
            </button>
          </li>;
        })}
      </ol>
      <div className="dots-hand">
        <div className="dots-names" role="group" aria-label="Names to place" hidden={full}>
          {names.map((model) => <button key={model.key} type="button" className={play.placed.includes(model.key) ? 'is-gone' : undefined} aria-pressed={heldName === model.key} onClick={() => tapName(model.key)}>{model.family}</button>)}
        </div>
        {full ? <div className="dots-check">
          <button type="button" className="eco-btn eco-btn-primary" aria-disabled={tried >= 0} onClick={check}>Check</button>
          <p>{checksLeft(left)}</p>
          {play.checks.length ? <ul aria-label="Your checks. Press one to put those names back.">
            {play.checks.map((names, index) => <li key={index}><button type="button" aria-pressed={tried === index} onClick={() => { setHeld(null); onChange({ ...play, placed: names }, false); }}>
              <span>Check {index + 1}</span><b>{rightIn(play.keys, names)} right</b>
            </button></li>)}
          </ul> : null}
        </div> : null}
      </div>
    </div>
  </div>;
}

type Props = { data: GameData; day: number; archive: boolean; url: string; active: boolean; next: NextDaily; end: SetEnd };

/** The day's six, then as many practice sixes as the player wants. */
export default function DotsGame({ data, day, archive, url, active, next, end }: Props) {
  // This component only renders in the browser once the day is known, so storage is safe to read here.
  const [play, setPlay] = useState<DotsPlay>(() => loadDots(data, day, archive));
  const [stats, setStats] = useState<DotsStats | null>(() => readJson<DotsStats | null>('stats:dots', null, isDotsStats));
  const [practice, setPractice] = useState<{ number: number; play: DotsPlay } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const recent = useRef<string[]>([]);

  // Pins the day's six for this browser, so a rebuild cannot swap a dot mid-game.
  const [dealt] = useState(play);
  useEffect(() => {
    if (dealt.keys.length && readDay('dots', day, archive) === null) writeStore(daySlot('dots', day, archive), JSON.stringify(dealt), false);
  }, [day, archive, dealt]);

  const change = (nextPlay: DotsPlay, checked: boolean) => {
    setPlay(nextPlay);
    if (checked && !archive && dotsOver(nextPlay)) {
      const record = recordDotsDay(readJson('stats:dots', emptyDotsStats(), isDotsStats), day, nextPlay);
      writeStore('stats:dots', JSON.stringify(record), false);
      setStats(record);
    }
    writeStore(daySlot('dots', day, archive), JSON.stringify(nextPlay), checked);
    if (checked && dotsOver(nextPlay)) showRound(root.current);
  };
  const another = () => {
    const skip = new Set([...play.keys, ...recent.current]);
    const six = dealDots<GameCandidate>(data.candidates.filter((model) => !skip.has(model.key)), `practice:${Math.floor(Math.random() * 0x7fffffff)}`, SPACING.middle).map((model) => model.key);
    if (!six.length) return;
    recent.current = six;
    setPractice({ number: (practice?.number ?? 0) + 1, play: newDots(six) });
    showRound(root.current);
  };

  if (!play.keys.length) return <p className="play-empty">No dots today: too few models have a recorded cost.</p>;

  if (practice) {
    return <div ref={root} className="play-anchor">
      <DotsBoard key={`practice-${practice.number}`} data={data} play={practice.play} active={active} title={`Practice ${practice.number}`} takeFocus
        onChange={(nextPlay) => setPractice({ ...practice, play: nextPlay })}
        aside={<button type="button" className="play-text-button" onClick={() => setPractice(null)}>Back to the daily</button>}
        ending={() => <div className="play-result-actions"><button type="button" className="eco-btn eco-btn-primary" onClick={another}>Another six</button></div>} />
    </div>;
  }

  const status = dotsStatus(play), over = dotsOver(play);
  return <div ref={root} className="play-anchor">
    <DotsBoard key="daily" data={data} play={play} active={active} onChange={change} takeFocus={false}
      title={over ? (archive ? 'Archive dots' : `Six names, six dots #${puzzleNumber(day)}`) : TITLE}
      ending={() => <>
        {end ? <p className="play-set-line">{end.line}</p> : null}
        <ResultActions result={archive ? null : dailyResultText('dots', day, status, url)} next={next} end={end}
          picture={archive ? null : dailyPicture('dots', day, status, play.checks.map((names) => rightIn(play.keys, names) / DOT_COUNT))}>
          <button type="button" className={`eco-btn ${next || end?.share ? 'eco-btn-secondary' : 'eco-btn-primary'}`} onClick={another}>Practice</button>
        </ResultActions>
      </>}
      stats={!archive && stats?.days ? <dl className="play-stats-inline">
        <div><dt>Days</dt><dd>{stats.days}</dd></div>
        <div><dt>Solved</dt><dd>{stats.solved}</dd></div>
        {stats.solved ? <div><dt>Average checks</dt><dd>{(stats.checks / stats.solved).toFixed(1)}</dd></div> : null}
      </dl> : null} />
  </div>;
}
