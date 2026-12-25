import { expect, test } from "bun:test";
import {
  LAST_VISIT_DISPLAY_LIMIT,
  buildVisitPayload,
  parseVisitTimestamp,
  resolveVisitStorage,
  updatesSinceLastVisit,
  visitPayload,
  visitReason,
  type VisitCandidate,
} from "./last-visit";

const NOW = Date.parse("2026-11-18T12:00:00Z");
const at = (iso: string) => Date.parse(iso);
const candidate = (id: string, family: string, releaseDate: string | null, firstSeen: string | null, provider = "Lab"): VisitCandidate => ({
  name: `${family} (${id})`, family, provider, href: `/models/${id}`, releaseDate, firstSeen,
});
const id = (item: VisitCandidate) => item.href.slice("/models/".length);
const payload = (candidates: VisitCandidate[], windowStart = "2026-07-21T00:00:00.000Z") => visitPayload(windowStart, candidates);

test("stored timestamps are accepted only when plausible", () => {
  expect(parseVisitTimestamp(String(at("2026-11-01T08:00:00Z")), NOW)).toBe(at("2026-11-01T08:00:00Z"));
  expect(parseVisitTimestamp(null, NOW)).toBeNull();
  expect(parseVisitTimestamp("", NOW)).toBeNull();
  expect(parseVisitTimestamp("not a date", NOW)).toBeNull();
  expect(parseVisitTimestamp("2026-11-01", NOW)).toBeNull();
  expect(parseVisitTimestamp("1000", NOW)).toBeNull();
  // A clock far in the future would hide every update forever.
  expect(parseVisitTimestamp(String(NOW + 86_400_000), NOW)).toBeNull();
  expect(parseVisitTimestamp(String(NOW + 60_000), NOW)).toBe(NOW + 60_000);
});

test("a first visit has no baseline and records this view", () => {
  expect(resolveVisitStorage(null, null, NOW)).toEqual({ baseline: null, session: "", stored: String(NOW) });
  // A reload in the same tab stays a first visit even though a timestamp is now stored.
  expect(resolveVisitStorage(String(NOW - 1000), "", NOW)).toEqual({ baseline: null, session: "", stored: String(NOW) });
});

test("a returning visit pins its baseline for the tab session and records each view", () => {
  const previous = at("2026-11-01T08:00:00Z");
  const first = resolveVisitStorage(String(previous), null, NOW);
  expect(first).toEqual({ baseline: previous, session: String(previous), stored: String(NOW) });
  const reload = resolveVisitStorage(first.stored, first.session, NOW + 5000);
  expect(reload.baseline).toBe(previous);
  expect(reload.stored).toBe(String(NOW + 5000));
  // A corrupted session value falls back to showing nothing rather than guessing.
  expect(resolveVisitStorage(String(previous), "garbage", NOW).baseline).toBeNull();
});

test("release days count only when after the visit's UTC day; first observation compares exactly", () => {
  const visit = at("2026-10-26T15:00:00Z");
  expect(visitReason(candidate("a", "A", "2026-10-26", null), visit)).toBeNull();
  expect(visitReason(candidate("a", "A", "2026-10-27", null), visit)).toEqual({ reason: "released", date: "2026-10-27" });
  expect(visitReason(candidate("a", "A", "2026-10-20", "2026-10-26T16:00:00Z"), visit)).toEqual({ reason: "observed", date: "2026-10-26T16:00:00Z" });
  expect(visitReason(candidate("a", "A", "2026-10-20", "2026-10-26T14:00:00Z"), visit)).toBeNull();
  // A release day wins over the first-observed time when both qualify.
  expect(visitReason(candidate("a", "A", "2026-10-28", "2026-10-28T21:00:00Z"), visit)?.reason).toBe("released");
});

test("missing or malformed dates are never treated as new", () => {
  const visit = at("2026-10-01T00:00:00Z");
  expect(visitReason(candidate("a", "A", null, null), visit)).toBeNull();
  expect(visitReason(candidate("a", "A", "2026-13-40", "soon"), visit)).toBeNull();
});

test("updates are grouped per provider and family, newest first, with an exact total inside the window", () => {
  const result = updatesSinceLastVisit(payload([
    candidate("terra-low", "Terra", "2026-10-26", "2026-10-26T21:00:00Z", "OpenAI"),
    candidate("terra-max", "Terra", "2026-10-26", "2026-10-26T21:00:00Z", "OpenAI"),
    candidate("carbon", "Carbon", "2026-10-28", "2026-10-28T21:00:00Z", "Google"),
    candidate("flash", "Flash", "2026-10-17", "2026-10-30T17:00:00Z", "DeepSeek"),
    candidate("other-terra", "Terra", "2026-10-25", null, "Other lab"),
    candidate("old", "Old", "2026-09-01", "2026-09-02T00:00:00Z"),
  ]), at("2026-10-20T00:00:00Z"));
  expect(result.items.map(id)).toEqual(["flash", "carbon", "terra-low", "other-terra"]);
  expect(result.items[0]).toMatchObject({ reason: "observed", date: "2026-10-30T17:00:00Z" });
  expect(result.total).toBe(4);
  expect(result.complete).toBe(true);
});

test("nothing new means an empty result, and the display limit keeps the true total", () => {
  const many = Array.from({ length: 9 }, (_, index) => candidate(`m${index}`, `F${index}`, `2026-11-0${index + 1}`, null));
  expect(updatesSinceLastVisit(payload(many), NOW).items).toEqual([]);
  const limited = updatesSinceLastVisit(payload(many), at("2026-10-01T00:00:00Z"), 3);
  expect(limited.items.map(id)).toEqual(["m8", "m7", "m6"]);
  expect(limited.total).toBe(9);
});

test("a visit older than the shipped window reports an incomplete count", () => {
  const result = updatesSinceLastVisit(payload([candidate("a", "A", "2026-10-01", null)], "2026-07-21T00:00:00.000Z"), at("2026-05-01T00:00:00Z"));
  expect(result.total).toBe(1);
  expect(result.complete).toBe(false);
});

// Made-up records: 40 families of three, some seen days after their release, some on the same day, some with one date only.
const DAY = 86_400_000, START = at("2026-08-01T00:00:00Z");
const madeUp = Array.from({ length: 120 }, (_, index) => {
  const family = index % 40, released = (family * 7) % 90 + index % 3, seen = released + (index * 5) % 11, day = (n: number) => new Date(START + n * DAY).toISOString();
  return candidate(`m${index}`, `F${family}`, index % 13 ? day(released).slice(0, 10) : null, index % 17 ? day(seen).replace("T00", `T${10 + index % 9}`) : null, `Lab ${family % 4}`);
});
/** The strip worked out from every record, as the page did when it carried them all. */
function fromAll(candidates: VisitCandidate[], visit: number, limit: number) {
  const seen = new Set<string>();
  const updates = candidates
    .flatMap((item) => { const why = visitReason(item, visit); return why ? [{ ...item, ...why, time: at(why.date.length === 10 ? `${why.date}T00:00:00Z` : why.date) }] : []; })
    .sort((a, b) => b.time - a.time || a.name.localeCompare(b.name))
    .filter((item) => { const key = `${item.provider} ${item.family}`; return !seen.has(key) && Boolean(seen.add(key)); });
  return { names: updates.slice(0, limit).map((item) => `${item.name} ${item.reason} ${item.date}`), total: updates.length };
}

test("the page carries few records, and every last visit still gets the same names, dates and total", () => {
  const short = visitPayload("2026-08-01T00:00:00.000Z", madeUp);
  expect(short.candidates.length).toBeLessThan(madeUp.length / 2);
  // Every three hours from long before the first record to after the last, and right at each moment something stops being new.
  const moments = madeUp.flatMap((item) => [item.releaseDate && at(`${item.releaseDate}T00:00:00Z`), item.firstSeen && at(item.firstSeen)]).filter((moment) => typeof moment === "number");
  const visits = [START - 400 * DAY, ...Array.from({ length: 8 * 120 }, (_, index) => START - 5 * DAY + index * DAY / 8), ...moments.flatMap((moment) => [moment - 1, moment, moment + 1])];
  for (const visit of visits) for (const limit of [3, LAST_VISIT_DISPLAY_LIMIT]) {
    const got = updatesSinceLastVisit(short, visit, limit);
    expect({ names: got.items.map((item) => `${item.name} ${item.reason} ${item.date}`), total: got.total }).toEqual(fromAll(madeUp, visit, limit));
  }
});

test("a first visit, a wrong clock and an unreadable date show nothing, and a very old visit shows the newest", () => {
  const now = START + 110 * DAY, short = visitPayload("2026-08-01T00:00:00.000Z", madeUp);
  const strip = (stored: string | null) => {
    const { baseline } = resolveVisitStorage(stored, null, now);
    return baseline === null ? null : updatesSinceLastVisit(short, baseline);
  };
  for (const stored of [null, "", "yesterday", "NaN", String(now + 30 * DAY)]) expect(strip(stored)).toBeNull();
  const old = strip(String(START - 200 * DAY));
  expect(old?.items).toHaveLength(LAST_VISIT_DISPLAY_LIMIT);
  expect([old?.total, old?.complete]).toEqual([fromAll(madeUp, START - 200 * DAY, 6).total, false]);
  // Everything was already there: nothing to name.
  expect(strip(String(now - 1))).toMatchObject({ items: [], total: 0 });
});

test("the server payload keeps only recent records with real dates", () => {
  const built = buildVisitPayload([
    { id: "new", name: "New", family: "New", provider: "Lab", href: "/models/new", releaseDate: "2026-11-01", firstSeen: "2026-11-01T10:00:00Z" },
    { id: "late-seen", name: "Late", family: "Late", provider: "Lab", href: "/models/late", releaseDate: "2025-01-01", firstSeen: "2026-10-30T00:00:00Z" },
    { id: "stale", name: "Stale", family: "Stale", provider: "Lab", href: "/models/stale", releaseDate: "2025-01-01", firstSeen: "2025-01-02T00:00:00Z" },
    { id: "undated", name: "Undated", family: "Undated", provider: "Lab", href: "/models/undated", releaseDate: null, firstSeen: null },
    { id: "bad", name: "Bad", family: "Bad", provider: "Lab", href: "/models/bad", releaseDate: "soon", firstSeen: "" },
    { id: "nameless", name: null, family: "", provider: "Lab", href: "/models/x", releaseDate: "2026-11-01", firstSeen: null },
  ], NOW, 120);
  expect(built.candidates.map(id)).toEqual(["late", "new"]);
  expect(built.candidates[0]).toMatchObject({ releaseDate: "2025-01-01", firstSeen: "2026-10-30T00:00:00Z" });
  expect(built.windowStart).toBe("2026-07-21T00:00:00.000Z");
});
