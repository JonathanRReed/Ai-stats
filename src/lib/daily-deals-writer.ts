/**
 * Writes src/data/daily-deals.json. Saving only adds days, and no row a saved day points at is ever
 * changed. replaceDay is the one exception, for a day still to come. The rule and the format are in
 * daily-deals.ts.
 */
import { HAND_COUNT } from './budget-game';
import { DOT_COUNT } from './daily-dots';
import { dayDate, utcDayIndex, type GameData } from './daily-game';
import { dealFor, emptyDeals, openDay, releasePool, toRuns, type DayDeal, type DealsFile, type OpenedDay, type SavedDay } from './daily-deals';
import { LINEUP_CARDS } from './daily-lineup';
import { ARCHIVE_DAYS, PAIR_COUNT, PLACE_ROUNDS } from './daily-set';

/** Days saved in advance, so a refresh can fail for this long before a day falls back to the rules. */
export const DAYS_AHEAD = 3;

/** A deal is saved for good, so one dealt from thin data is refused. */
function complete(deal: DayDeal): string | null {
  const short = (Object.entries({
    pairs: deal.pairs.length === PAIR_COUNT, dots: deal.dots?.length === DOT_COUNT, place: deal.place.length === PLACE_ROUNDS,
    lineup: deal.lineup.length === LINEUP_CARDS + 1, budget: deal.budget.length === HAND_COUNT,
  })).filter(([, full]) => !full).map(([game]) => game);
  return short.length ? short.join(', ') : null;
}

/** `rows` with `row` in it, and where it is. The list grows and is never reordered. */
function rowOf(rows: string[], cells: Array<string | number | null | undefined>): number {
  const row = cells.map((cell) => cell ?? '').join('|');
  const at = rows.indexOf(row);
  return at >= 0 ? at : rows.push(row) - 1;
}

/** `file` with one more day in it. */
function append(file: DealsFile, day: number, from: OpenedDay): DealsFile {
  const date = dayDate(day);
  const next: DealsFile = { ...file, families: [...file.families], records: [...file.records], models: [...file.models], releases: [...file.releases], pools: [...file.pools], days: { ...file.days } };
  const models = [...from.candidates, ...from.reserve];
  const cards = (from.deal.budget ?? []).flatMap((hand) => hand.cards);
  const named = new Map([...cards.map((card) => [card.key, { family: card.family, lab: card.lab }] as const), ...models.map((model) => [model.key, { family: model.family, lab: model.provider }] as const)]);

  const familyRow = (key: string) => rowOf(next.families, [key, named.get(key)?.family ?? key, named.get(key)?.lab]);
  const pointRow = new Map(from.points.map((point) => [point.id, rowOf(next.records, [point.id, familyRow(point.family), point.x, point.y, point.release, point.effort])]));
  const modelRow = new Map(models.map((model) => [model.key, rowOf(next.models, [pointRow.get(model.pointId), model.name, model.blendedPrice, model.reasoningLevels])]));
  const releaseRow = new Map(from.releases.map((item) => [item.key, rowOf(next.releases, [item.name, item.lab, item.date])]));

  const pool = { axis: from.axis, index: from.indexVersion, records: toRuns([...pointRow.values()]), models: toRuns([...modelRow.values()]), top: from.candidates.length, speeds: models.map((model) => (model.speed === null ? null : Math.round(model.speed))) };
  const same = next.pools.findIndex((other) => JSON.stringify(other) === JSON.stringify(pool));
  const { pairs, dots, name, place, month, lineup, budget } = from.deal;
  const saved: SavedDay = {
    pool: same >= 0 ? same : next.pools.push(pool) - 1,
    ...(pairs ? { pairs: pairs.map((pair) => [pair.question, modelRow.get(pair.left)!, modelRow.get(pair.right)!]) } : {}),
    ...(dots ? { dots: dots.map((key) => modelRow.get(key)!) } : {}),
    ...(name ? { name: modelRow.get(name)! } : {}),
    ...(place ? { place: place.map((key) => modelRow.get(key)!) } : {}),
    ...(month ? { month: month.map((key) => releaseRow.get(key)!) } : {}),
    ...(lineup ? { lineup: lineup.map((key) => releaseRow.get(key)!) } : {}),
    ...(budget ? { budget: budget.map((hand) => [hand.budget, ...hand.cards.map((card) => pointRow.get(card.id)!)]) } : {}),
  };
  next.days[date] = saved;
  next.days = Object.fromEntries(Object.entries(next.days).sort(([a], [b]) => a.localeCompare(b)));
  return next;
}

/** `file` with `day` dealt from `data`. Throws when the day is already there, or would not read back as it was dealt. */
export function addDay(file: DealsFile, data: GameData, day: number): DealsFile {
  if (file.days[dayDate(day)]) throw new Error(`${dayDate(day)} is already saved, and a saved deal never changes.`);
  const deal = dealFor(data, day), short = complete(deal);
  if (short) throw new Error(`${dayDate(day)} is not saved: today's data cannot fill ${short}.`);
  const dated = new Set(deal.lineup);
  const next = append(file, day, { ...data, reserve: data.reserve ?? [], releases: releasePool(data).filter((item) => dated.has(item.key)), deal });
  if (JSON.stringify(openDay(next, day)!.deal) !== JSON.stringify(deal)) throw new Error(`${dayDate(day)} does not read back as it was dealt.`);
  return next;
}

/** Throws unless every row and every day of `before` is still in `after`, unchanged. Only `replaced` may differ. */
export function assertKept(before: DealsFile, after: DealsFile, replaced?: string): void {
  for (const table of ['families', 'records', 'models', 'releases', 'pools'] as const) {
    if (JSON.stringify(after[table].slice(0, before[table].length)) !== JSON.stringify(before[table])) throw new Error(`Saved ${table} changed.`);
  }
  for (const [date, day] of Object.entries(before.days)) if (date !== replaced && JSON.stringify(after.days[date]) !== JSON.stringify(day)) throw new Error(`The saved deal of ${date} changed.`);
}

/** A replacement has to be built and live before anyone can open the day. */
export const REPLACE_NOTICE_HOURS = 2;
const HOUR_MS = 3_600_000;

/** Why `date` cannot be replaced at `now`, or null when it can. */
export function replaceRefusal(file: DealsFile, date: string, now: Date): string | null {
  const starts = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(starts) || new Date(starts).toISOString().slice(0, 10) !== date) return `"${date}" is not a date. Write it as YYYY-MM-DD.`;
  if (!file.days[date]) return `${date} is not saved, so there is nothing to replace.`;
  if (now.getTime() >= starts) return `${date} has started (00:00 UTC), and a day that has started never changes.`;
  if (starts - now.getTime() <= REPLACE_NOTICE_HOURS * HOUR_MS) return `${date} starts within ${REPLACE_NOTICE_HOURS} hours, which is too soon for the site to rebuild.`;
  return null;
}

/** `file` with one day still to come dealt again from `data`. Every other day, and every row, stays as it was. */
export function replaceDay(file: DealsFile, data: GameData, date: string, now: Date): DealsFile {
  const refusal = replaceRefusal(file, date, now);
  if (refusal) throw new Error(refusal);
  const { [date]: old, ...others } = file.days;
  const next = addDay({ ...file, days: others }, data, utcDayIndex(new Date(date)));
  if (JSON.stringify(next.days[date]) === JSON.stringify(old)) throw new Error(`Current data deals ${date} exactly as it is saved, so nothing was replaced.`);
  assertKept(file, next, date);
  return next;
}

/** The days a page can show: the archive, today and the days ahead. */
export const daysToHold = (today: number): number[] =>
  Array.from({ length: ARCHIVE_DAYS + 1 + DAYS_AHEAD }, (_, index) => today - ARCHIVE_DAYS + index).filter((day) => day >= 0);

/** Adds the missing days around `today` and leaves every other one alone. */
export function saveMissing(file: DealsFile, data: GameData, today: number): DealsFile {
  const next = daysToHold(today).filter((day) => !file.days[dayDate(day)]).reduce((kept, day) => addDay(kept, data, day), file);
  assertKept(file, next);
  return next;
}

/** A file of its own holding only these days, for the page to ship. */
export const pickDays = (file: DealsFile, days: number[]): DealsFile =>
  days.reduce((picked, day) => { const opened = openDay(file, day); return opened ? append(picked, day, opened) : picked; }, emptyDeals());

/** One row or day to a line, so a day's diff reads as added lines. */
export function printDeals(file: DealsFile): string {
  const rows = (list: unknown[]) => (list.length ? `[\n${list.map((item) => JSON.stringify(item)).join(',\n')}\n]` : '[]');
  const tables = (['families', 'records', 'models', 'releases', 'pools'] as const).map((table) => `"${table}": ${rows(file[table])}`);
  const days = Object.entries(file.days).map(([date, day]) => `"${date}": ${JSON.stringify(day)}`).join(',\n');
  return `{\n"version": 1,\n${tables.join(',\n')},\n"days": {\n${days}\n}\n}\n`;
}
