import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AXIS_LABELS, MAX_GUESSES, chartDistance, chartSpan, closeness, cluesFor, compareGuess, costRange, dailyPick, guessMark, guessResultText, HEAT_GAUGE, HEAT_WORDS, heatFor, indexRange, parseStats,
  puzzleNumber, recordResult, revealedClueCount, type Clue, type GameCandidate, type GameData, type GameStats, type GuessFeedback,
} from '../../lib/daily-game';
import { dotMoment, nameStatus } from '../../lib/daily-set';
import { NAME_HINTS, nameShortlist } from '../../lib/play-hints';
import { CHOICE_TRIES, choiceSet, practiceTarget } from '../../lib/practice-game';
import GameChart, { type ChartMark } from './GameChart';
import FamilySearch from './FamilySearch';
import FactLine from './FactLine';
import ResultActions, { Swap, type NextDaily, type SetEnd } from './ResultActions';
import { candidatesByKey, loadGuesses } from './day-state';
import { daySlot, formatDay, formatIndex, formatMoney, labStyle, pinnedAnswer, readDay, readStore, recalledAnswer, writeStore } from './play-utils';
import { feel } from './juice';
import { dailyPicture, type PictureInput } from './share-picture';
import { showRound } from './use-play';

type Input = 'choices' | 'type';
type Practice = { number: number; seed: number; target: GameCandidate };

const isHintCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= NAME_HINTS;

/* Feedback cells: each describes the mystery relative to the guess. Arrows match the chart's axes. */
const CELLS = {
  index: { label: 'Score', higher: '↑ higher', lower: '↓ lower', same: 'same' },
  cost: { label: 'Cost', more: '→ pricier', less: '← cheaper', same: 'same' },
  speed: { label: 'Speed', faster: 'faster', slower: 'slower', same: 'same' },
  lab: { label: 'Lab', same: 'same', different: 'other' },
  release: { label: 'Released', earlier: 'earlier', later: 'later', same: 'same day' },
} as const;
type CellKey = keyof typeof CELLS;

/** A clue as a chip: the label carries the unit, so the value stays short enough to sit two or three to a row. */
const CHIPS: Record<Clue['id'], [label: string, short: (value: string) => string]> = {
  release: ['Released', (value) => value],
  price: ['Per 1M', (value) => value.replace(' per 1M tokens (blended 3:1)', '')],
  speed: ['Tokens/s', (value) => value.replace(' output tokens per second', '')],
  reasoning: ['Reasoning settings', (value) => value.replace(/^Measured at (\d+).*$/, '$1')],
  lab: ['Lab', (value) => value],
};
const CELL_KEYS = Object.keys(CELLS) as CellKey[];

function cell(feedback: GuessFeedback, key: CellKey, near: boolean) {
  const value = feedback[key];
  if (value === null) return { label: CELLS[key].label, value: 'unknown', tone: 'missing', near: false };
  const text = (CELLS[key] as unknown as Record<string, string>)[value];
  return { label: CELLS[key].label, value: text, tone: value === 'same' ? 'match' : near ? 'near' : 'miss', near: near && value !== 'same' };
}

const SPOKEN: Record<string, string> = {
  'index:higher': 'scores higher', 'index:lower': 'scores lower', 'index:same': 'has the same Index',
  'cost:more': 'costs more', 'cost:less': 'costs less', 'cost:same': 'costs the same',
  'speed:faster': 'is faster', 'speed:slower': 'is slower', 'speed:same': 'is as fast',
  'lab:same': 'is from the same lab', 'lab:different': 'is from another lab',
  'release:earlier': 'came out earlier', 'release:later': 'came out later', 'release:same': 'came out the same day',
};
const sentence = (guess: GameCandidate, feedback: GuessFeedback) =>
  `Not ${guess.family}. The mystery model ${CELL_KEYS.filter((key) => feedback[key] !== null).map((key) => SPOKEN[`${key}:${feedback[key]}`]).join(', ')}.`;

function winLine(count: number, input: Input): string {
  if (count === 1) return input === 'choices' ? 'Got it first try.' : 'First guess. That is a very good read of the chart.';
  if (input === 'choices') return 'Got it on the second try.';
  return count <= 3 ? `Got it in ${count}. You know where these models sit.` : `Got it in ${count}.`;
}

type TabProps = { data: GameData; day: number; archive: boolean; url: string; next: NextDaily; end: SetEnd };

const nothing = () => {};

/** The puzzle's boxes for the server HTML: the chart's grey dots and every control, with the day's own words left blank. */
export function GuessFrame({ data }: { data: GameData }) {
  return <div className="play-game">
    <div className="play-stage">
      <GameChart domain={data.points} background={data.points} marks={[]} axis={data.axis} indexVersion={data.indexVersion} label="Today’s puzzle is loading." />
      <p className="play-chart-note">{'\u00a0'}</p>
    </div>
    <div className="play-side">
      <div className="play-round-head"><h2>Which model is the copper dot?</h2></div>
      <div><FamilySearch candidates={data.candidates} exclude={[]} disabled={false} onGuess={nothing} onProblem={nothing} /></div>
      <div className="play-tries">
        <p><span className="play-pips" aria-hidden="true">{Array.from({ length: MAX_GUESSES }, (_, index) => <i key={index} />)}</span>{MAX_GUESSES} of {MAX_GUESSES} guesses left</p>
        <button type="button" className="play-hint-button"><Swap show={0} words={['Hint: show the lab', 'Hint: cut to 3 names']} /></button>
      </div>
      {/* A first puzzle opens one clue free, so the row is drawn with that chip waiting for its value. */}
      <section className="play-clues" aria-label="Clues"><ul><li className="is-open"><span>{CHIPS.release[0]}</span><strong>{'\u00a0'}</strong></li><li className="is-locked">Next miss opens one</li></ul></section>
    </div>
  </div>;
}

/** The day's puzzle, then as many practice rounds as the player wants. */
export default function GuessGame({ data, day, archive, url, next, end }: TabProps) {
  const [practice, setPractice] = useState<Practice | null>(null);
  const [input, setInput] = useState<Input>('choices');
  const [tally, setTally] = useState({ played: 0, solved: 0 });
  const recent = useRef<string[]>([]);
  const root = useRef<HTMLDivElement>(null);

  const another = () => {
    const seed = Math.floor(Math.random() * 0x7fffffff);
    const today = readDay('answer:guess', day, archive) ?? dailyPick(data.candidates, day, 'guess')?.key ?? '';
    const target = practiceTarget(data.candidates, seed, [today, ...recent.current]);
    if (!target) return;
    recent.current = [...recent.current, target.key].slice(-20);
    setPractice({ number: (practice?.number ?? 0) + 1, seed, target });
    showRound(root.current);
  };

  return <div ref={root} className="play-anchor">
    <GuessRound key={practice ? `practice-${practice.number}` : 'daily'} data={data} day={day} archive={archive} url={url} next={next} end={end} practice={practice}
      input={practice ? input : 'type'} onInput={setInput} tally={tally} onAnother={another} onDaily={() => setPractice(null)}
      onFinish={(won) => setTally((current) => ({ played: current.played + 1, solved: current.solved + (won ? 1 : 0) }))} />
  </div>;
}

type RoundProps = TabProps & {
  practice: Practice | null;
  input: Input;
  onInput: (input: Input) => void;
  tally: { played: number; solved: number };
  onAnother: () => void;
  onDaily: () => void;
  onFinish: (won: boolean) => void;
};

function GuessRound({ data, day, archive, url, next, end, practice, input, onInput, tally, onAnother, onDaily, onFinish }: RoundProps) {
  const byKey = useMemo(() => candidatesByKey(data), [data]);
  // This component only renders in the browser once the day is known, so storage is safe to read here.
  const daily = practice === null;
  const mystery = useMemo(() => practice?.target ?? pinnedAnswer('answer:guess', day, archive, dailyPick(data.candidates, day, 'guess'), byKey), [practice, data.candidates, day, archive, byKey]);
  const span = useMemo(() => chartSpan(data.points), [data.points]);
  const [keys, setKeys] = useState<string[]>(() => daily ? loadGuesses(data, day, archive) : []);
  const [hints, setHints] = useState(() => {
    const stored = daily ? Number(readDay('hints:guess', day, archive) ?? 0) : 0;
    return isHintCount(stored) ? stored : 0;
  });
  const [stats, setStats] = useState<GameStats | null>(() => parseStats(readStore('stats:guess')));
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  /** The guess made on this visit, so a reload does not replay old reveals. */
  const [fresh, setFresh] = useState<string | null>(null);
  const entry = useRef<HTMLDivElement>(null);
  const choices = useMemo(() => (practice ? choiceSet(data.candidates, practice.target, practice.seed) : []), [practice, data.candidates]);

  const tries = input === 'choices' ? CHOICE_TRIES : MAX_GUESSES;
  const guesses = keys.map((key) => byKey.get(key)!).filter(Boolean);
  const won = Boolean(mystery && keys.includes(mystery.key));
  const misses = guesses.filter((guess) => guess.key !== mystery?.key).length;
  const over = won || guesses.length >= tries;
  const clues = mystery ? cluesFor(mystery) : [];
  // A first-ever puzzle opens one clue for free, so a new player has somewhere to start.
  const [first] = useState(() => daily && !archive && !stats?.played);
  const unlocked = over ? clues.length : revealedClueCount(misses + (first ? 1 : 0), clues.length);
  // Once a miss has opened the Lab clue, the lab hint would only repeat it, so the next hint cuts to three names.
  const labOpen = clues.findIndex((clue) => clue.id === 'lab') < unlocked && clues.some((clue) => clue.id === 'lab');
  // A lab the player was given for free is not a hint they took.
  const [labFree, setLabFree] = useState(() => daily && readDay('hintfree:guess', day, archive) === '1');
  const hintsTaken = Math.max(0, hints - (labFree ? 1 : 0));

  useEffect(() => {
    if (!daily || archive || !over) return;
    const record = recordResult(parseStats(readStore('stats:guess')), day, won, guesses.length);
    writeStore('stats:guess', JSON.stringify(record));
    setStats(record);
  }, [daily, archive, over, won, day, guesses.length]);

  if (!mystery) return <p className="play-empty">No puzzle today: the build had no measured models to choose from.</p>;

  const guess = (candidate: GameCandidate) => {
    if (over || keys.includes(candidate.key)) return;
    const played = [...keys, candidate.key];
    const hit = candidate.key === mystery.key;
    const ended = hit || played.length >= tries;
    setKeys(played);
    setFresh(candidate.key);
    setProblem('');
    if (daily) writeStore(daySlot('guess', day, archive), JSON.stringify(played));
    else if (ended) onFinish(hit);
    if (hit) { setMessage(`Correct. It is ${mystery.family}. ${winLine(played.length, input)}`); return; }
    const heat = heatFor(candidate, mystery, span);
    // A near miss feels like progress; the rest get the small "no".
    feel(heat === 'hot' || heat === 'warm' ? 'small' : 'miss', entry.current);
    const clue = input === 'type' ? clues[played.length - (first ? 0 : 1)] : undefined;
    setMessage(`${HEAT_WORDS[heat]}. ${sentence(candidate, compareGuess(candidate, mystery))}${ended ? ` Out of guesses. It was ${mystery.family}.` : clue ? ` New clue. ${clue.label}: ${clue.value}.` : ''}`);
  };

  const takeHint = () => {
    if (over || hints >= NAME_HINTS) return;
    const skipLab = hints === 0 && labOpen;
    const level = skipLab ? NAME_HINTS : hints + 1;
    setHints(level);
    if (skipLab) setLabFree(true);
    if (daily) {
      if (skipLab) writeStore(daySlot('hintfree:guess', day, archive), '1');
      writeStore(daySlot('hints:guess', day, archive), JSON.stringify(level));
    }
    const names = nameShortlist(data.candidates, mystery, level, `${day}:${mystery.key}`, keys).map((item) => item.family);
    setMessage(level === 1 ? `It is from ${mystery.provider}: ${names.join(', ')}.` : `It is one of ${names.join(', ')}.`);
  };

  const axis = AXIS_LABELS[data.axis];
  const wrong = guesses.filter((item) => item.key !== mystery.key);
  // A finished four-name round puts all four on the chart, which is half the fun of it.
  const others = over && input === 'choices' ? choices.filter((item) => item.key !== mystery.key && !keys.includes(item.key)) : [];
  const marks: ChartMark[] = [
    ...wrong.map((item): ChartMark => {
      const heat = heatFor(item, mystery, span);
      // On a phone the names would pile up, so the dot carries its number in the guess list.
      return { id: item.pointId, x: item.cost, y: item.index, label: `${item.family}, ${heat}`, shortLabel: `${keys.indexOf(item.key) + 1} ${heat}`, tone: 'guess', heat };
    }),
    ...others.map((item): ChartMark => ({ id: item.pointId, x: item.cost, y: item.index, label: item.family, tone: 'guess' })),
    over ? { id: 'answer', x: mystery.cost, y: mystery.index, label: mystery.family, tone: 'answer' } : { id: 'mystery', x: mystery.cost, y: mystery.index, tone: 'mystery' },
  ];
  const drawn = new Set([mystery.pointId, ...wrong.map((item) => item.pointId), ...others.map((item) => item.pointId)]);
  const background = data.points.filter((point) => !drawn.has(point.id));
  const where = `Index ${indexRange(mystery.index)}, ${axis.short} ${costRange(mystery.cost) ?? 'not recorded'}`;
  const chartLabel = over
    ? `${data.points.length} models plotted by ${axis.short} and AA Intelligence Index. The answer, ${mystery.family}, is highlighted at Index ${formatIndex(mystery.index)} and ${formatMoney(mystery.cost)} ${axis.unit}.`
    : `${data.points.length} models plotted by ${axis.short} and AA Intelligence Index, all unlabelled. The mystery model is the copper point: ${where}.${wrong.length ? ` Your guesses are labelled: ${wrong.map((item) => item.family).join(', ')}.` : ''}`;
  const outcomes = guesses.map((item) => guessMark(item, mystery, span));
  // The gap is drawn from the latest guess while playing, and from the nearest one at the reveal.
  const closest = [...wrong].sort((a, b) => chartDistance(a, mystery, span) - chartDistance(b, mystery, span))[0];
  const from = over ? closest : wrong.at(-1);
  const yesterday = daily && !archive && day >= 1 ? recalledAnswer(`answer:guess:${day - 1}`, dailyPick(data.candidates, day - 1, 'guess'), byKey) : null;
  const shortlist = !over && input === 'type' ? nameShortlist(data.candidates, mystery, hints, `${day}:${mystery.key}`, keys) : [];

  return <div className="play-game">
    <div className="play-stage">
      <GameChart domain={data.points} background={background} marks={marks} axis={data.axis} indexVersion={data.indexVersion} label={chartLabel}
        links={from ? [{ x1: from.cost, y1: from.index, x2: mystery.cost, y2: mystery.index, draw: from.key === fresh }] : undefined} />
      <p className="play-chart-note">{over ? <>The copper dot is <strong>{mystery.family}</strong>.</> : <>The copper dot sits at Index {indexRange(mystery.index)} and {costRange(mystery.cost)} {axis.unit}.</>}</p>
    </div>

    <div className="play-side">
      {/* Once the daily is answered the question is gone, and the answer takes its place. */}
      {over && daily ? <h2 className="sr-only">Name the dot, finished</h2> : <div className="play-round-head">
        <h2>{daily ? 'Which model is the copper dot?' : `Practice round ${practice.number}`}</h2>
        {daily ? null : <button type="button" className="play-text-button" onClick={onDaily}>Back to the daily</button>}
      </div>}

      {!daily && !keys.length && !hints ? <div className="play-segment" role="group" aria-label="How to answer">
        <button type="button" aria-pressed={input === 'choices'} onClick={() => onInput('choices')}>Pick from four</button>
        <button type="button" aria-pressed={input === 'type'} onClick={() => onInput('type')}>Type the name</button>
      </div> : null}

      {input === 'choices' ? <div ref={entry} className="play-choices" role="group" aria-label="Which model is the copper dot?">
        {choices.map((choice) => {
          const picked = keys.includes(choice.key);
          const answer = over && choice.key === mystery.key;
          return <button key={choice.key} type="button" className={answer ? 'is-answer' : picked ? 'is-wrong' : undefined}
            aria-disabled={over || picked} onClick={() => guess(choice)}>
            <strong>{choice.family}</strong>
            <span>{choice.provider}</span>
            {formatDay(choice.release) ? <span>Out {formatDay(choice.release)}</span> : null}
            {answer ? <em>The answer</em> : picked ? <em>Not this one</em> : null}
          </button>;
        })}
      </div> : !over ? <div ref={entry}><FamilySearch candidates={data.candidates} exclude={keys} disabled={over} onGuess={guess} onProblem={(text) => { setProblem(text); setMessage(text); }} /></div> : null}

      {!over ? <div className="play-tries">
        <p><span className="play-pips" aria-hidden="true">{Array.from({ length: tries }, (_, index) => <i key={index} className={index < guesses.length ? 'is-used' : undefined} />)}</span>
          {tries - guesses.length} of {tries} {input === 'choices' ? 'tries' : 'guesses'} left</p>
        {input === 'type' ? hints < NAME_HINTS
          ? <button type="button" className="play-hint-button" onClick={takeHint}><Swap show={hints === 0 && !labOpen ? 0 : 1} words={['Hint: show the lab', 'Hint: cut to 3 names']} /></button>
          : <span className="play-hint-done">{hintsTaken < NAME_HINTS ? 'Hint used' : 'Both hints used'}</span> : null}
      </div> : null}
      {problem && !over ? <p className="play-problem" aria-hidden="true">{problem}</p> : null}

      {shortlist.length ? <div className="play-names">
        <p>{hints === 1 ? `It is from ${mystery.provider}.` : 'It is one of these.'}</p>
        <ul>{shortlist.map((item) => <li key={item.key}><button type="button" onClick={() => guess(item)}>{item.family}</button></li>)}</ul>
      </div> : null}
      <p className="sr-only" aria-live="polite" role="status">{message}</p>

      {/* A clue opens on each miss, right under the box the guess came from. */}
      {input === 'type' && !over ? <section className="play-clues" aria-label="Clues">
        <ul>
          {clues.map((clue, index) => index < unlocked || (clue.id === 'lab' && hints > 0)
            ? <li key={clue.id} className="is-open"><span>{CHIPS[clue.id][0]}</span><strong>{CHIPS[clue.id][1](clue.value)}</strong></li> : null)}
          {unlocked < clues.length ? <li className="is-locked">{unlocked ? 'Next miss opens one' : 'Each miss opens a clue'}</li> : null}
        </ul>
      </section> : null}

      {over ? <Reveal data={data} focus={fresh !== null} end={daily ? end : null} mystery={mystery} won={won} line={won ? winLine(guesses.length, input) : 'Out of guesses.'}
        axisUnit={axis.unit} result={daily && !archive ? guessResultText(puzzleNumber(day), outcomes, url, hintsTaken) : null} picture={daily && !archive ? dailyPicture('name', day, nameStatus(outcomes, MAX_GUESSES, hintsTaken)) : null}
        stats={daily && !archive ? stats : null} count={guesses.length} tally={daily ? null : tally} onAnother={onAnother} daily={daily} next={daily ? next : null} /> : null}

      {guesses.length ? <section className="play-guesses" aria-labelledby="play-guesses-heading">
        <h3 id="play-guesses-heading">{won && guesses.length === 1 ? 'Your guess' : 'The dot, next to each guess'}</h3>
        <ol reversed>
          {guesses.map((item, index) => ({ item, index })).reverse().map(({ item, index }) => {
            const feedback = compareGuess(item, mystery);
            const close = closeness(item, mystery);
            const heat = heatFor(item, mystery, span);
            return <li key={item.key} className={[feedback.correct ? 'is-correct' : '', item.key === fresh ? 'is-fresh' : ''].join(' ').trim() || undefined}>
              <div className="play-guess-head">
                <span className="play-guess-number">{index + 1}</span>
                <strong><span className="play-lab-dot" style={labStyle(item.family, item.provider)} aria-hidden="true" />{item.family}</strong>
                {feedback.correct ? null : <span className={`play-heat is-${heat}`}><span aria-hidden="true">{HEAT_GAUGE[heat]} </span>{HEAT_WORDS[heat]}</span>}
                <span className="play-guess-values">{formatIndex(item.index)} at {formatMoney(item.cost)}</span>
              </div>
              {feedback.correct ? <p className="play-guess-correct">That’s the one.</p> :
                <ul className="play-cells" aria-label={`The mystery next to ${item.family}`}>
                  {CELL_KEYS.map((key) => {
                    const value = cell(feedback, key, key === 'index' ? close.index : key === 'cost' ? close.cost : false);
                    return <li key={key} className={`is-${value.tone}`}><span>{value.label}</span><b>{value.value}</b><small>{value.near ? 'close' : ''}</small></li>;
                  })}
                </ul>}
            </li>;
          })}
        </ol>
      </section> : null}

      {yesterday ? <p className="play-yesterday">Yesterday was {yesterday.path ? <a href={yesterday.path}>{yesterday.family}</a> : <strong>{yesterday.family}</strong>}, Index {formatIndex(yesterday.index)}.</p> : null}
    </div>
  </div>;
}

type RevealProps = {
  data: GameData; next: NextDaily; focus: boolean; mystery: GameCandidate; won: boolean; line: string; axisUnit: string; result: string | null; picture: PictureInput | null;
  stats: GameStats | null; count: number; tally: { played: number; solved: number } | null; onAnother: () => void; daily: boolean; end: SetEnd;
};

function Reveal({ data, next, end, focus, mystery, won, line, axisUnit, result, picture, stats, count, tally, onAnother, daily }: RevealProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Keyboard users land on the answer when the game ends (the control they were on is gone).
  useEffect(() => {
    if (!focus) return;
    heading.current?.focus();
    if (won) feel(dotMoment(won, count), heading.current);
  }, [focus, won, count]);
  const released = formatDay(mystery.release);
  const best = stats ? Math.max(1, ...stats.distribution) : 1;
  return <section className={`play-reveal${won ? ' is-won' : ''}${focus ? ' is-fresh' : ''}`} style={labStyle(mystery.family, mystery.provider)} aria-labelledby="play-reveal-heading">
    <p className={`play-reveal-kicker${daily ? ' play-game-name' : ''}`} data-game={daily ? 'name' : undefined}>{line}</p>
    <h3 id="play-reveal-heading" ref={heading} tabIndex={-1} className="play-lab-name">{mystery.family}</h3>
    <p className="play-reveal-lab">{mystery.provider}, measured as {mystery.name}</p>
    <dl className="play-readouts">
      <div><dt>AA Index</dt><dd>{formatIndex(mystery.index)}</dd></div>
      <div><dt>Cost</dt><dd>{formatMoney(mystery.cost)} <span>{axisUnit}</span></dd></div>
      {mystery.blendedPrice !== null ? <div><dt>Blended price</dt><dd>{formatMoney(mystery.blendedPrice)} <span>per 1M</span></dd></div> : null}
      {mystery.speed !== null ? <div><dt>Speed</dt><dd>{mystery.speed.toFixed(0)} <span>tokens/s</span></dd></div> : null}
      {released ? <div><dt>Released</dt><dd>{released}</dd></div> : null}
    </dl>
    {end ? <p className="play-set-line">{end.line}</p> : null}
    <ResultActions result={result} picture={picture} next={next} end={end}>
      <button type="button" className={`eco-btn ${next || end?.share ? 'eco-btn-secondary' : 'eco-btn-primary'}`} onClick={onAnother}>{daily ? 'Practice' : 'Next round'}</button>
    </ResultActions>
    <FactLine data={data} model={mystery} />
    {tally && tally.played ? <p className="play-tally">You’ve solved {tally.solved} of {tally.played} practice {tally.played === 1 ? 'round' : 'rounds'} this visit. Daily stats don’t change.</p> : null}
    {/* One lost puzzle is not a record worth charting. */}
    {stats && (stats.wins || stats.played > 1) ? <div className="play-stats">
      <dl>
        <div><dt>Played</dt><dd>{stats.played}</dd></div>
        <div><dt>Won</dt><dd>{Math.round((stats.wins / stats.played) * 100)}%</dd></div>
        <div><dt>Win streak</dt><dd>{stats.currentStreak}</dd></div>
        <div><dt>Best</dt><dd>{stats.maxStreak}</dd></div>
      </dl>
      {stats.wins ? <table className="play-distribution">
        <caption>Wins by guess number</caption>
        <tbody>{stats.distribution.map((value, index) => <tr key={index} className={won && index === count - 1 ? 'is-today' : undefined}>
          <th scope="row">{index + 1}</th>
          <td><span style={{ width: `${(value / best) * 100}%` }} /></td>
          <td className="num">{value}</td>
        </tr>)}</tbody>
      </table> : null}
    </div> : null}
  </section>;
}
