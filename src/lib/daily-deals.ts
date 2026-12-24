/**
 * What each UTC day deals in every daily at /play, and the saved file those deals are read from.
 *
 * THE RULE. src/data/daily-deals.json holds one deal per day, and a day that has started (00:00 UTC)
 * never changes: not when a model arrives or leaves, and not when an Index, a cost or a date is
 * corrected. Everyone who opens that day gets the same puzzles and is scored on the same numbers.
 * scripts/save-daily-deals.mjs adds missing days and refuses to touch the others, so a correction
 * reaches the first day that has not been saved yet.
 *
 * A wrong puzzle on a day still to come can be replaced by a person, one date at a time, up to two
 * hours before it starts: scripts/replace-daily-deal.mjs. It deals that day again from current data,
 * leaves every other day and row as it was, and logs what it did. No workflow may run it.
 *
 * A saved day carries the numbers it was dealt from, so it needs nothing from today's data to play.
 * What today's data still adds is links, and the price and Index printed beside a dated release, which
 * the games label as current. A day with no saved deal is dealt by the rules below from today's data.
 */
import { budgetDeck, dailyHands, type BudgetCard, type BudgetHand } from './budget-game';
import { dailyDots } from './daily-dots';
import { dailyPick, dayDate, placeablePool, utcDayIndex, type GameAxis, type GameCandidate, type GameData, type GamePoint } from './daily-game';
import { lineupDeal, withoutNames } from './daily-lineup';
import { monthContext, packReleases, unpackReleases, type Release } from './daily-month';
import { dailyPairs, easiestFirst, placeTargets, type Pair } from './daily-set';
import { factRival } from './play-facts';

/** One day of every daily. Models and releases are named by key; a budget hand carries its own cards. `name` and `month` are only on days saved before Six names, six dots and Line up took their places, and such a day has no `dots`. */
export type DayDeal = { pairs: Pair[]; dots?: string[]; name?: string; place: string[]; month?: string[]; lineup: string[]; budget: BudgetHand[] };

/* What the games read ------------------------------------------------------- */
/** Every model a stored game might name, including any that has slipped out of the pool since. */
export const candidatesByKey = (data: GameData) => new Map([...(data.known ?? []), ...(data.reserve ?? []), ...data.candidates].map((candidate) => [candidate.key, candidate]));
export const placePool = (data: GameData): GameCandidate[] => {
  const keys = new Set(data.placeable);
  return data.candidates.filter((candidate) => keys.has(candidate.key));
};
const releaseCache = new WeakMap<GameData, Release[]>();
/** The "Guess the month" pool, unpacked once. */
export function releasePool(data: GameData): Release[] {
  let pool = releaseCache.get(data);
  if (!pool) releaseCache.set(data, pool = unpackReleases(data.releases ?? ''));
  return pool;
}

/* The rules ----------------------------------------------------------------- */
/** The day's deals, worked out from `data`. A deal it was saved with is kept, and the others are dealt around it. */
function dealByRule(data: GameData, day: number): DayDeal {
  const kept = data.dealt ?? {}, byKey = candidatesByKey(data), pool = releasePool(data);
  const models = (keys: string[]) => keys.flatMap((key) => byKey.get(key) ?? []);
  // A day saved with Name the dot keeps it. It is dealt again only from a pool too thin for six dots.
  const dots = kept.dots ?? (kept.name ? [] : dailyDots(data.candidates, day).map((item) => item.key));
  const name = kept.name ?? (dots.length ? undefined : dailyPick(data.candidates, day, 'guess')?.key);
  const hidden = name ? [name] : dots;
  const place = kept.place ?? easiestFirst(placeTargets(placePool(data), day, hidden), data.candidates).map((item) => item.key);
  // The pairs show values, so they are dealt around every answer.
  const answers = [...hidden, ...place];
  const pairs = kept.pairs ?? dailyPairs(data.candidates, day, answers);

  // Another daily prints these dates outright, so they are not asked again.
  const shown = models([...(name ? [name] : []), ...place]).map((item) => item.family);
  const { month } = kept;
  // Line up prints dates too. A day that still holds Guess the month names what came out around each answer, which would date a card just as well.
  const dates = month ? pool.filter((item) => month.includes(item.key)) : [];
  const told = dates.flatMap((target) => monthContext(pool, target).named);
  const lineup = kept.lineup ?? lineupDeal(pool, day, [...shown, ...[...dates, ...told].map((item) => item.name)]).map((item) => item.key);

  let budget = kept.budget;
  if (!budget) {
    // Cards show an Index and then a cost, so the other answers and the pairs' own records stay out.
    const asked = models(pairs.flatMap((pair) => [pair.left, pair.right])).map((model) => model.pointId);
    // The fact under each reveal in those games can print one more record's cost.
    const rivals = models([...answers, ...pairs.map((pair) => pair.right)]).flatMap((model) => factRival({ ...data, dealt: { dots } }, model)?.id ?? []);
    budget = dailyHands(budgetDeck(data), day, answers, [...asked, ...rivals]);
  }
  return { pairs, ...(dots.length ? { dots } : {}), ...(name ? { name } : {}), place, ...(month ? { month } : {}), lineup, budget };
}

const dealCache = new WeakMap<GameData, Map<number, DayDeal>>();
/** What `day` deals: as saved, or by the rules when it was not. */
export function dealFor(data: GameData, day: number): DayDeal {
  const view = dataForDay(data, day);
  const days = dealCache.get(view) ?? new Map<number, DayDeal>();
  dealCache.set(view, days);
  let deal = days.get(day);
  if (!deal) days.set(day, deal = dealByRule(view, day));
  return deal;
}

/* The saved file ------------------------------------------------------------- */
/**
 * Rows are written once and pointed at by number, so a value that does not change is stored once however
 * many days use it. Every list only ever grows. Lists of row numbers are written as runs: "0-43 45 50-60".
 */
export type DealsFile = {
  version: 1;
  /** key|family|lab */
  families: string[];
  /** One plotted record: id|family row|cost|Index|release date|effort */
  records: string[];
  /** One model a game can ask about: its record row|name|blended price|reasoning settings */
  models: string[];
  /** name|lab|date */
  releases: string[];
  /** What a day was dealt from. `top` is how many of the models are in the pool; the rest are its reserve. */
  pools: Array<{ axis: GameAxis; index: string | null; records: string; models: string; top: number; speeds: Array<number | null> }>;
  /** By UTC date. Every game but `pool` is optional, so a game can join the file on any day. */
  days: Record<string, SavedDay>;
};
export type SavedDay = {
  pool: number;
  /** question, left model, right model */
  pairs?: Array<['index' | 'cost', number, number]>;
  /** The models behind dots 1 to 6. */
  dots?: number[];
  name?: number;
  place?: number[];
  month?: number[];
  lineup?: number[];
  /** The budget in cents, then the record of each card in order. */
  budget?: number[][];
};
export const emptyDeals = (): DealsFile => ({ version: 1, families: [], records: [], models: [], releases: [], pools: [], days: {} });

export const toRuns = (rows: number[]): string => {
  const runs: Array<[number, number]> = [];
  for (const row of rows) {
    const last = runs.at(-1);
    if (last && row === last[1] + 1) last[1] = row; else runs.push([row, row]);
  }
  return runs.map(([from, to]) => (from === to ? String(from) : `${from}-${to}`)).join(' ');
};
export const fromRuns = (runs: string): number[] => (runs ? runs.split(' ').flatMap((run) => {
  const [from, to = from] = run.split('-').map(Number);
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}) : []);

const orNull = (value: string): number | null => (value === '' ? null : Number(value));
type Row = { point: GamePoint; family: string; lab: string };
function readRecord(file: DealsFile, row: number): Row {
  const [id, familyRow, x, y, release, effort] = file.records[row].split('|');
  const [key, family, lab] = file.families[Number(familyRow)].split('|');
  return { point: { id, family: key, x: Number(x), y: Number(y), release: release || null, ...(effort ? { effort } : {}) }, family, lab };
}
function readModel(file: DealsFile, row: number, speed: number | null): GameCandidate {
  const [record, name, blended, settings] = file.models[row].split('|');
  const { point, family, lab } = readRecord(file, Number(record));
  return { key: point.family, family, name, provider: lab, index: point.y, cost: point.x, blendedPrice: orNull(blended), speed, release: point.release, reasoningLevels: Number(settings), path: null, pointId: point.id };
}
function readCard(file: DealsFile, row: number): BudgetCard {
  const { point, family, lab } = readRecord(file, row);
  return { id: point.id, key: point.family, family, lab, effort: point.effort ?? null, index: point.y, cents: Math.round(point.x * 100) };
}

/** One saved day in the games' own terms, or null when that day was not saved. */
export type OpenedDay = Pick<GameData, 'axis' | 'indexVersion' | 'points' | 'candidates'> & { reserve: GameCandidate[]; releases: Array<Pick<Release, 'key' | 'name' | 'lab' | 'date'>>; deal: Partial<DayDeal> };
export function openDay(file: DealsFile, day: number): OpenedDay | null {
  const saved = file.days[dayDate(day)];
  if (!saved) return null;
  const pool = file.pools[saved.pool], models = fromRuns(pool.models).map((row, index) => readModel(file, row, pool.speeds[index]));
  const modelKey = (row: number) => readModel(file, row, null).key;
  const release = (row: number): Release => unpackReleases(`${file.releases[row]}||||`)[0];
  const { pairs, dots, name, place, month, lineup, budget } = saved;
  return {
    axis: pool.axis, indexVersion: pool.index, points: fromRuns(pool.records).map((row) => readRecord(file, row).point),
    candidates: models.slice(0, pool.top), reserve: models.slice(pool.top),
    releases: [...new Set([...(month ?? []), ...(lineup ?? [])])].map(release),
    deal: {
      ...(pairs ? { pairs: pairs.map(([question, left, right]) => ({ question, left: modelKey(left), right: modelKey(right) })) } : {}),
      ...(dots ? { dots: dots.map(modelKey) } : {}),
      ...(name === undefined ? {} : { name: modelKey(name) }),
      ...(place ? { place: place.map(modelKey) } : {}),
      ...(month ? { month: month.map((row) => release(row).key) } : {}),
      ...(lineup ? { lineup: lineup.map((row) => release(row).key) } : {}),
      ...(budget ? { budget: budget.map(([cents, ...cards]) => ({ budget: cents, cards: cards.map((row) => readCard(file, row)), moves: [], banked: false })) } : {}),
    },
  };
}

/* One day's data -------------------------------------------------------------- */
const files = new WeakMap<GameData, DealsFile | null>();
const savedDeals = (data: GameData): DealsFile | null => {
  if (!files.has(data)) files.set(data, data.saved ? (JSON.parse(data.saved) as DealsFile) : null);
  return files.get(data)!;
};
/** The games at least one saved day on this page holds. */
export const savedGames = (data: GameData): Set<string> => new Set(Object.values(savedDeals(data)?.days ?? {}).flatMap(Object.keys));

/** The days on this page that were saved with Name the dot. Every other day holds Six names, six dots. */
export const nameDays = (data: GameData): number[] =>
  Object.entries(savedDeals(data)?.days ?? {}).flatMap(([date, day]) => (day.name !== undefined && !day.dots ? [utcDayIndex(new Date(date))] : []));

const views = new WeakMap<GameData, Map<number, GameData>>();
const madeFrom = new WeakMap<GameData, { data: GameData; day: number }>();
/**
 * The data `day` is played on: the numbers saved with its deal, or today's when it has none. Every
 * screen, clue, fact and score of a daily reads this, so a later correction reaches none of them.
 */
export function dataForDay(data: GameData, day: number): GameData {
  const origin = madeFrom.get(data);
  if (origin) return origin.day === day ? data : dataForDay(origin.data, day);
  const file = savedDeals(data);
  if (!file) return data;
  const made = views.get(data) ?? new Map<number, GameData>();
  views.set(data, made);
  const cached = made.get(day);
  if (cached) return cached;
  const opened = openDay(file, day);
  if (!opened) return data;

  const now = candidatesByKey(data);
  const linked = (model: GameCandidate): GameCandidate => ({ ...model, path: now.get(model.key)?.path ?? null });
  const candidates = opened.candidates.map(linked), reserve = opened.reserve.map(linked);
  const held = new Set([...candidates, ...reserve].map((model) => model.key));
  // The day's releases keep the name and date they were dealt with, in place of today's entry for the same one.
  const current = releasePool(data), listed = new Map(current.map((item) => [item.key, item]));
  const releases = [...withoutNames(current, opened.releases.map((item) => item.name)),
    ...opened.releases.map((item): Release => ({ ...item, index: null, price: null, speed: null, path: null, ...numbersOf(listed.get(item.key)) }))]
    .sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  const view: GameData = {
    // The file does not record the day its numbers were read, and today's date would be a wrong one.
    axis: opened.axis, indexVersion: opened.indexVersion, dataDate: null, points: opened.points, candidates, reserve,
    placeable: placeablePool(candidates, opened.points).map((model) => model.key), releases: packReleases(releases),
    dealt: opened.deal, known: [...now.values()].filter((model) => !held.has(model.key)),
  };
  made.set(day, view);
  madeFrom.set(view, { data, day });
  return view;
}
const numbersOf = (item: Release | undefined) => (item ? { index: item.index, price: item.price, speed: item.speed, path: item.path } : {});
