/**
 * Rules for "Guess the month", the fourth daily at /play: five releases, each to be dated on a
 * month timeline. Pure and seeded, like the other games.
 *
 * Its pool is wider than the other games' on purpose. They ask about today's measurements, so they
 * use current top models. A date game needs history, so it reads every Artificial Analysis record
 * with a release date from the labs below.
 */
import type { ExplorerModel } from './compare-series';
import { DISPUTED_RELEASES } from './aa-corrections';
import { dailyPick, hashString, PLACE_MAX } from './daily-game';
import { familySlug } from './site-routes';

export const MONTH_ROUNDS = 5;

/** Labs a player is likely to have heard of. A date can't be reasoned about from a name nobody knows. */
export const MONTH_LABS = [
  'OpenAI', 'Anthropic', 'Google', 'Meta', 'Mistral', 'DeepSeek', 'Alibaba', 'SpaceXAI',
  'Z.ai', 'Kimi', 'MiniMax', 'Cohere', 'NVIDIA', 'Microsoft', 'Amazon',
];

const labKey = (lab: string): string => lab.toLowerCase().replace(/[^a-z0-9]/g, '');
const MONTH_LAB_KEYS = new Set(MONTH_LABS.map(labKey));
/** Labs on the list with no release in the pool: a sign that the source renamed one. */
export const missingLabs = (pool: Release[]): string[] => {
  const present = new Set(pool.map((item) => labKey(item.lab)));
  return MONTH_LABS.filter((lab) => !present.has(labKey(lab)));
};

export type Release = {
  key: string;
  name: string;
  lab: string;
  /** YYYY-MM-DD, the first release Artificial Analysis records under this name. */
  date: string;
  index: number | null;
  /** Blended 3:1 price per 1M tokens. */
  price: number | null;
  /** Output tokens a second. */
  speed: number | null;
  path: string | null;
};

/* Names ------------------------------------------------------------------- */
const MONTH_WORD = 'Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec|January|February|March|April|August|September|October|November|December';
/** Date stamps labs put in names: 0613, 1017, 2507. Any of them would print the answer. */
const STAMP = /(?:^|[\s-])(?:(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])|2[2-9](?:0[1-9]|1[0-2]))(?=$|[\s-])/g;
/** Parameter counts and context sizes: 70B, 8x7B, A22B, E4B, 2.4T, 80k. */
const SIZE = /(?:^|[\s-])(?:\d+x\d+(?:\.\d+)?B|[AE]?\d+(?:\.\d+)?[BMT]|\d+k)(?=$|[\s-])/gi;
/** Records that are not a release of their own, or whose name is two models at once. */
const SKIP = /realtime|chatgpt|distill|\bOCR\b|context\)|\bQ4_|\b\d+GB\b|\bR1 0528 Qwen/i;

const tidy = (name: string): string => name.replace(/\s+/g, ' ').replace(/[\s-]+$/, '').trim();

/**
 * A model's name with everything that dates it taken off: brackets, date stamps, "Preview" and
 * "Instruct". Null for a record that is not a release of its own.
 */
export function releaseName(family: string): string | null {
  if (SKIP.test(family)) return null;
  return tidy(family.replace(/\([^)]*\)/g, ' ')
    .replace(new RegExp(`\\b(?:${MONTH_WORD})\\.?\\s*['’]?\\s*(?:20)?2\\d\\b`, 'gi'), ' ')
    .replace(/\b(?:Preview|Experimental|Instruct|Reasoning(?: Beta)?|Thinking Experimental)\b/gi, ' ')
    .replace(/(^|[\s-])Chat(?=$|[\s-])/g, '$1')
    .replace(STAMP, ' ')) || null;
}
/** The name without its size, where a version number is left to tell it apart: "Llama 3.1 405B" is a "Llama 3.1". */
export function lineName(name: string): string {
  const sized = tidy(name.replace(SIZE, ' '));
  return /\d/.test(sized) ? sized : name;
}

const releaseKey = (lab: string, name: string): string => familySlug(`${lab} ${name.replace(/\+/g, ' plus ')}`);
const positive = (value: number | null | undefined): number | null => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

const PREVIEW = /\b(?:preview|experimental|beta)\b/i;
/** Two publishers this many days apart, in different months, are describing different events. */
const DISPUTE_DAYS = 14;
const daysBetween = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / 86_400_000;
const disputed = new Set(DISPUTED_RELEASES.map((item) => releaseKey(item.lab, item.name)));
/** A name and date from another publisher, used only to catch a release dated to a later event. */
export type DatedModel = { name: string; date: string };

/**
 * One release per name and lab, dated to its first record. Sizes of one release are joined under its line name.
 * A release with no single month is left out: a preview and a final version from different months, one
 * another publisher dates well before, or one on the reviewed list.
 */
export function buildReleases(records: ExplorerModel[], releases: Map<string, string | null>, pagePaths: Map<string, string>, indexVersion: string | null, elsewhere: DatedModel[] = []): Release[] {
  const earliest = new Map<string, string>();
  for (const item of elsewhere) {
    const name = releaseName(item.name)?.toLowerCase();
    if (name && !(earliest.get(name)! <= item.date)) earliest.set(name, item.date);
  }
  const groups = new Map<string, Array<{ model: ExplorerModel; name: string; date: string }>>();
  for (const model of records) {
    const date = releases.get(model.id);
    if (model.source !== 'aa' || !date || !model.provider || !MONTH_LAB_KEYS.has(labKey(model.provider))) continue;
    const name = releaseName(model.family);
    if (!name) continue;
    const key = releaseKey(model.provider, lineName(name));
    groups.set(key, [...(groups.get(key) ?? []), { model, name, date }]);
  }
  // An older Index is a different scale, so only the version the rest of the page uses is shown.
  const indexOf = (model: ExplorerModel): number | null =>
    model.current === true && model.indexVersion === indexVersion && typeof model.intelligence === 'number' && Number.isFinite(model.intelligence) ? model.intelligence : null;
  return [...groups.values()].flatMap((rows) => {
    rows.sort((a, b) => a.date.localeCompare(b.date) || a.model.name.localeCompare(b.model.name));
    const final = rows.find((row) => !PREVIEW.test(row.model.name)), previewed = Boolean(final) && PREVIEW.test(rows[0].model.name);
    if (previewed && final!.date.slice(0, 7) !== rows[0].date.slice(0, 7)) return [];
    // The final version keeps its own day, not its preview's.
    const first = previewed ? final! : rows[0];
    // A lone size keeps its full name: calling it by the whole line would claim more than the record says.
    const base = new Set(rows.map((row) => row.name)).size > 1 ? lineName(first.name) : first.name;
    if (disputed.has(releaseKey(first.model.provider!, base))) return [];
    const other = earliest.get(base.toLowerCase());
    if (other && other.slice(0, 7) !== first.date.slice(0, 7) && daysBetween(other, first.date) > DISPUTE_DAYS) return [];
    // Only ever recorded as a preview, an experiment or a beta: say so, because a final version may have another date.
    const stage = final ? null : PREVIEW.exec(first.model.name)?.[0].toLowerCase();
    const name = !stage || base.toLowerCase().includes(stage) ? base : `${base} ${stage[0].toUpperCase()}${stage.slice(1)}`;
    // Numbers come from the best measured record of the first release, so they describe that model.
    const same = rows.filter((row) => row.date === first.date).map((row) => row.model)
      .sort((a, b) => (indexOf(b) ?? -1) - (indexOf(a) ?? -1) || Number(positive(b.priceBlended) !== null) - Number(positive(a.priceBlended) !== null));
    const best = same[0];
    return {
      key: releaseKey(first.model.provider!, name), name, lab: first.model.provider!, date: first.date,
      index: indexOf(best), price: positive(best.priceBlended), speed: positive(best.outputSpeed), path: pagePaths.get(best.id) ?? null,
    } satisfies Release;
  }).sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

/* The page ships the pool as one line per release: the same few hundred rows, a third of the bytes. */
export const packReleases = (list: Release[]): string =>
  list.map((item) => [item.name, item.lab, item.date, item.index ?? '', item.price ?? '', item.speed === null ? '' : Math.round(item.speed), item.path ?? ''].join('|')).join('\n');
export function unpackReleases(packed: string): Release[] {
  if (!packed) return [];
  return packed.split('\n').map((line) => {
    const [name, lab, date, index, price, speed, path] = line.split('|');
    const number = (value: string) => (value === '' ? null : Number(value));
    return { key: releaseKey(lab, name), name, lab, date, index: number(index), price: number(price), speed: number(speed), path: path || null };
  });
}

/* Months ------------------------------------------------------------------ */
/** A month as one number, so a stored pick does not move when the timeline grows. */
export const monthOf = (date: string): number => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (month: number): string => `${MONTHS[month % 12]} ${Math.floor(month / 12)}`;
export const shortMonth = (month: number): string => `${MONTHS[month % 12].slice(0, 3)} ${Math.floor(month / 12)}`;

export type Timeline = { first: number; last: number };
/** The months a player can pick: from the oldest release in the pool to the newest. */
export const timelineFor = (pool: Release[]): Timeline => {
  const months = pool.map((item) => monthOf(item.date));
  return months.length ? { first: Math.min(...months), last: Math.max(...months) } : { first: 0, last: 0 };
};
export const middleMonth = (timeline: Timeline): number => Math.round((timeline.first + timeline.last) / 2);

/* Scoring ----------------------------------------------------------------- */
/** A miss this small, in months, still scores in full. */
export const MONTH_FULL_WITHIN = 1;
/** How many months of miss it takes to cut the score to about a third. Printed under How to play. */
export const MONTH_FALLOFF = 6;
/** 1000 × e^(−(miss − 1) / 6), and in full within one month. */
export function monthScore(miss: number): number {
  return Math.round(PLACE_MAX * Math.exp(-Math.max(0, miss - MONTH_FULL_WITHIN) / MONTH_FALLOFF));
}

/* The day's five ---------------------------------------------------------- */
/**
 * One release from each stretch of the timeline, so a day is never five from one season. The edges
 * are fixed dates: a new release only ever joins the last stretch and leaves the rest as dealt.
 */
export const ERAS = ['2022-01-01', '2024-07-01', '2025-04-01', '2025-10-01', '2026-04-01'];
const eraOf = (date: string): number => ERAS.filter((start) => date >= start).length - 1;

/** `avoid` holds names whose release date another of today's games prints. */
export function monthTargets(pool: Release[], day: number, avoid: Iterable<string> = []): Release[] {
  if (!Number.isInteger(day) || day < 0) return [];
  const line = (name: string) => lineName(releaseName(name) ?? name).toLowerCase();
  const skip = new Set([...avoid].map(line));
  const open = pool.filter((item) => !skip.has(line(item.name)));
  const chosen: Release[] = [];
  for (let era = 0; era < ERAS.length; era++) {
    const stretch = open.filter((item) => eraOf(item.date) === era);
    const pick = dailyPick(stretch, day, `month:${era}`);
    if (pick) chosen.push(pick);
  }
  // A pool with an empty stretch is topped up from what is left.
  const rest = open.filter((item) => !chosen.includes(item)).sort((a, b) => hashString(`month:${day}:${a.key}`) - hashString(`month:${day}:${b.key}`));
  chosen.push(...rest.slice(0, Math.max(0, MONTH_ROUNDS - chosen.length)));
  // Dealt in a seeded order, or the first round would always be the oldest.
  return chosen.slice(0, MONTH_ROUNDS).sort((a, b) => hashString(`month-order:${day}:${a.key}`) - hashString(`month-order:${day}:${b.key}`));
}

/* What the reveal teaches ------------------------------------------------- */
const ago = (months: number): string => (months === 1 ? 'a month' : `${months} months`);
/**
 * The lab's releases either side of this one, and what else arrived the same month. `quiet` holds keys
 * another of today's games still asks to date, which are never named.
 */
export function monthContext(releases: Release[], target: Release, quiet: ReadonlySet<string> = new Set()): { before: string | null; after: string | null; same: Release[]; named: Release[] } {
  const pool = releases.filter((item) => !quiet.has(item.key));
  const lab = pool.filter((item) => item.lab === target.lab && item.key !== target.key);
  const previous = lab.filter((item) => item.date < target.date).at(-1);
  const next = lab.find((item) => item.date > target.date);
  const month = monthOf(target.date);
  const gap = (item: Release) => Math.abs(monthOf(item.date) - month);
  // Releases people are likeliest to know come first: bigger labs, in the order listed above.
  const same = pool.filter((item) => item.key !== target.key && item.lab !== target.lab && monthOf(item.date) === month)
    .sort((a, b) => MONTH_LABS.indexOf(a.lab) - MONTH_LABS.indexOf(b.lab) || a.date.localeCompare(b.date))
    .filter((item, position, list) => list.findIndex((other) => other.lab === item.lab) === position)
    .slice(0, 3);
  return {
    before: previous ? `${previous.name} came ${gap(previous) ? `${ago(gap(previous))} before` : 'out the same month'}` : null,
    after: next ? `${next.name} came ${gap(next) ? `${ago(gap(next))} after` : 'out the same month'}` : null,
    same,
    named: [previous, next, ...same].filter((item) => item !== undefined),
  };
}
