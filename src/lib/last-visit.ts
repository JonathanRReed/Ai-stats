/**
 * "Since your last visit" on the homepage. Pure logic only: the page stores a
 * single timestamp in localStorage (and the same timestamp in sessionStorage
 * so a reload in the same tab keeps showing what was new when the visit
 * began). Nothing leaves the browser and no cookie is set.
 *
 * A model counts as new when its source release date falls on a later UTC day
 * than the last visit, or when AI Stats first observed it after the last visit.
 * Release dates are day-precision, so a release on the same day as the visit
 * is not counted; first-observed timestamps are compared exactly.
 */

export const LAST_VISIT_STORAGE_KEY = 'aistats:last-visit';
export const LAST_VISIT_SESSION_KEY = 'aistats:last-visit-baseline';
/** Candidates older than this window are not shipped to the page. */
export const LAST_VISIT_WINDOW_DAYS = 120;
export const LAST_VISIT_DISPLAY_LIMIT = 6;

const DAY_MS = 86_400_000;
/** Anything before this is not a timestamp this site could have written. */
const EARLIEST_VALID_VISIT = Date.UTC(2024, 0, 1);
/** Allow a little clock skew between the visitor's clock and the stored value. */
const FUTURE_SKEW_MS = 5 * 60_000;

export type VisitCandidate = {
  name: string;
  family: string;
  provider: string;
  href: string;
  /** YYYY-MM-DD from the source record, or null when not recorded. */
  releaseDate: string | null;
  /** ISO timestamp when AI Stats first observed the record, or null. */
  firstSeen: string | null;
};

export type VisitUpdate = VisitCandidate & {
  reason: 'released' | 'observed';
  /** The date that qualified the record: the release day or the first-observed timestamp. */
  date: string;
};

export type VisitPayload = {
  /** Oldest event date included in `candidates` (ISO). Visits before it get an incomplete count. */
  windowStart: string;
  /** Only the records a strip can show: the newest few families for some last visit. */
  candidates: VisitCandidate[];
  /** Every family in the window, for the total: [new to anyone whose last visit was before this moment, how many families]. */
  families: [number, number][];
};

const isIsoDay = (value: string | null | undefined): value is string => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
};

const timestampOf = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** When a release day begins. Whether a release is new, and until when, both come from this one moment. */
const releaseDayStart = (value: string | null): number | null =>
  isIsoDay(value) ? Date.parse(`${value}T00:00:00Z`) : null;

const utcDayStart = (timestamp: number): number => Math.floor(timestamp / DAY_MS) * DAY_MS;

/** Reads a stored visit timestamp (milliseconds as a string). Returns null for anything malformed or implausible. */
export function parseVisitTimestamp(raw: unknown, now: number): number | null {
  if (typeof raw !== 'string' || !/^\d{10,16}$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value) || value < EARLIEST_VALID_VISIT || value > now + FUTURE_SKEW_MS) return null;
  return value;
}

export type VisitStorageState = {
  /** Last visit to compare against, or null for a first visit. */
  baseline: number | null;
  /** Value to keep in sessionStorage for the rest of this tab's visit ('' means first visit). */
  session: string;
  /** Value to write to localStorage: this page view, which becomes the next visit's baseline. */
  stored: string;
};

/**
 * Decides what the page compares against and what it writes back.
 * The session value pins the baseline for the whole tab session, so the strip
 * does not vanish on reload or after following a link and coming back.
 */
export function resolveVisitStorage(storedRaw: string | null, sessionRaw: string | null, now: number): VisitStorageState {
  if (sessionRaw !== null) {
    const pinned = sessionRaw === '' ? null : parseVisitTimestamp(sessionRaw, now);
    return {baseline: pinned, session: pinned === null ? '' : sessionRaw, stored: String(now)};
  }
  const baseline = parseVisitTimestamp(storedRaw, now);
  return {baseline, session: baseline === null ? '' : String(baseline), stored: String(now)};
}

/** Why a record is new since `lastVisit`, or null when it is not. Release day wins over first observation. */
export function visitReason(candidate: VisitCandidate, lastVisit: number): Pick<VisitUpdate, 'reason' | 'date'> | null {
  const released = releaseDayStart(candidate.releaseDate);
  if (released !== null && lastVisit < released) return {reason: 'released', date: candidate.releaseDate!};
  const observed = timestampOf(candidate.firstSeen);
  if (observed !== null && observed > lastVisit) return {reason: 'observed', date: candidate.firstSeen!};
  return null;
}

const familyKey = (candidate: VisitCandidate): string => JSON.stringify([candidate.provider, candidate.family]);

const eventTime = (update: Pick<VisitUpdate, 'reason' | 'date'>): number =>
  update.reason === 'released' ? releaseDayStart(update.date) ?? 0 : timestampOf(update.date) ?? 0;

/** Records new since `lastVisit`, one per provider and family (its newest qualifying variant), newest first. Ties keep their order. */
function newFamilies(candidates: VisitCandidate[], lastVisit: number): VisitUpdate[] {
  const qualifying = candidates
    .map((candidate) => {
      const reason = visitReason(candidate, lastVisit);
      return reason ? {...candidate, ...reason} : null;
    })
    .filter((update): update is VisitUpdate => update !== null)
    .sort((a, b) => eventTime(b) - eventTime(a) || a.name.localeCompare(b.name));
  const seen = new Set<string>();
  return qualifying.filter((update) => {
    const key = familyKey(update);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * What the strip shows for a last visit. `complete` is false when the visit is
 * older than the shipped window, so the total is a lower bound.
 */
export function updatesSinceLastVisit(payload: VisitPayload, lastVisit: number, limit = LAST_VISIT_DISPLAY_LIMIT): {items: VisitUpdate[]; total: number; complete: boolean} {
  const windowStart = timestampOf(payload.windowStart);
  return {
    items: newFamilies(payload.candidates, lastVisit).slice(0, Math.max(0, limit)),
    total: payload.families.reduce((total, [until, count]) => lastVisit < until ? total + count : total, 0),
    complete: windowStart !== null && lastVisit >= windowStart,
  };
}

/**
 * Server side: every visitor gets this data, and a strip names six families at most. So the page
 * carries the records that some last visit would show, and only a date for each other family.
 */
export function visitPayload(windowStart: string, candidates: VisitCandidate[]): VisitPayload {
  // What is new changes only when the last visit passes one of these moments.
  const moments = (candidate: VisitCandidate) =>
    [releaseDayStart(candidate.releaseDate), timestampOf(candidate.firstSeen)].filter((moment) => moment !== null);
  const shown = new Set([...new Set(candidates.flatMap(moments))]
    .flatMap((moment) => newFamilies(candidates, moment - 1).slice(0, LAST_VISIT_DISPLAY_LIMIT).map((update) => update.href)));
  const newUntil = new Map<string, number>();
  for (const candidate of candidates) {
    const key = familyKey(candidate), last = Math.max(newUntil.get(key) ?? 0, ...moments(candidate));
    if (last) newUntil.set(key, last);
  }
  const counts = new Map<number, number>();
  for (const until of newUntil.values()) counts.set(until, (counts.get(until) ?? 0) + 1);
  return {windowStart, candidates: candidates.filter((candidate) => shown.has(candidate.href)), families: [...counts].sort(([a], [b]) => b - a)};
}

export type VisitSourceModel = {
  id: string;
  name: string | null;
  family: string;
  provider: string;
  href: string;
  releaseDate: string | null | undefined;
  firstSeen: string | null | undefined;
};

/**
 * Server side: takes the records with a valid release day or first-observed
 * time inside the window ending at `now`, and shortens them for the page.
 */
export function buildVisitPayload(models: VisitSourceModel[], now: number, windowDays = LAST_VISIT_WINDOW_DAYS): VisitPayload {
  const windowStart = utcDayStart(now - windowDays * DAY_MS);
  // By id, so that two records with the same name and date always come in the same order.
  const candidates = models.toSorted((a, b) => a.id.localeCompare(b.id)).flatMap((model): VisitCandidate[] => {
    if (!model.name) return [];
    const releaseDate = isIsoDay(model.releaseDate) ? model.releaseDate : null;
    const firstSeen = timestampOf(model.firstSeen) !== null ? model.firstSeen! : null;
    const latest = Math.max(releaseDayStart(releaseDate) ?? -Infinity, timestampOf(firstSeen) ?? -Infinity);
    if (!Number.isFinite(latest) || latest < windowStart || latest > now + DAY_MS) return [];
    return [{name: model.name, family: model.family, provider: model.provider, href: model.href, releaseDate, firstSeen}];
  });
  return visitPayload(new Date(windowStart).toISOString(), candidates);
}
