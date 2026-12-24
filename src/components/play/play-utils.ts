/** Browser-only helpers for the /play island. Every storage access survives blocked or missing storage. */
import { formatPoints } from '../../lib/format-utils';
import type { CSSProperties } from 'react';
import { labFamilyColor } from '../../lib/family-color';
import { shownCost } from '../../lib/higher-lower';

export const STORE_PREFIX = 'aistats-play:v1:';

export function readStore(key: string): string | null {
  try { return window.localStorage.getItem(STORE_PREFIX + key); } catch { return null; }
}
/** Fired after a write, so the Today set can show a daily moving the moment it does. */
export const STORE_EVENT = 'aistats-play:store';
export const announceStore = (): void => { window.dispatchEvent(new Event(STORE_EVENT)); };
/** `announce` is false while a reveal is still playing, so the Today set does not give the result away early. */
export function writeStore(key: string, value: string, announce = true): void {
  try { window.localStorage.setItem(STORE_PREFIX + key, value); } catch { /* storage blocked: the game still works for this visit */ }
  if (announce) announceStore();
}

export function readJson<T>(key: string, fallback: T, valid: (value: unknown) => value is T): T {
  return parseJson(readStore(key), fallback, valid);
}
export function parseJson<T>(raw: string | null, fallback: T, valid: (value: unknown) => value is T): T {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    return valid(value) ? value : fallback;
  } catch { return fallback; }
}

/** Where one day's progress is written. Archive plays are kept apart from the days that count. */
export const daySlot = (name: string, day: number, archive: boolean): string => (archive ? `archive:${name}:${day}` : `${name}:${day}`);
/** What to show for a day: an archive replay if one was started, otherwise the play made on the day. */
export const readDay = (name: string, day: number, archive: boolean): string | null =>
  (archive ? readStore(daySlot(name, day, true)) : null) ?? readStore(daySlot(name, day, false));

/**
 * The answer a visitor was first shown for a day. The pool can shift when the site rebuilds, so a
 * game in progress, a finished game and "yesterday's answer" are all judged against what was played.
 */
export function pinnedAnswer<T extends { key: string }>(name: string, day: number, archive: boolean, computed: T | null, byKey: ReadonlyMap<string, T>): T | null {
  const stored = readDay(name, day, archive);
  const kept = stored ? byKey.get(stored) : undefined;
  if (kept) return kept;
  // Quiet: this runs while a game renders for the first time.
  if (computed) writeStore(daySlot(name, day, archive), computed.key, false);
  return computed;
}
/** A past day's answer as this visitor saw it, falling back to the current build's answer. */
export function recalledAnswer<T extends { key: string }>(slot: string, computed: T | null, byKey: ReadonlyMap<string, T>): T | null {
  const stored = readStore(slot);
  return (stored ? byKey.get(stored) : undefined) ?? computed;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch { return false; }
  }
}

const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export const formatDay = (value: string | null): string | null => (value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value.slice(0, 10) + 'T00:00:00Z')) : null);
export const formatMoney = shownCost;
export const formatIndex = formatPoints;
const shortDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const formatShortDay = (value: string): string => shortDay.format(new Date(value + 'T00:00:00Z'));

/** A lab's hue, the same one it has on Compare. Set it where the model is named; play.css decides what takes it. */
export const labStyle = (family: string, lab: string): CSSProperties => ({ '--lab': labFamilyColor(family, lab) }) as CSSProperties;
