import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { TOP_LEVELS, type LevelCount, type LevelRow, type LevelsOff } from './levels';
import { DEFAULT_KEY, isChoice, levelsKey, maxShown, onMaxChange } from './max-reasoning-setting';

const subscribe = (run: () => void) => onMaxChange(run);
/** The default in the server's HTML and while it hydrates, then the visitor's choice. */
export function useLevelsOff(): LevelsOff {
  const key = useSyncExternalStore(subscribe, () => levelsKey(), () => DEFAULT_KEY);
  return useMemo(() => new Set(key.split(' ').filter(Boolean) as LevelRow[]), [key]);
}
/** Whether "Max reasoning" is on, off or half on, for the top levels this page has a row for. MAX_BOOT says the same. */
export function maxState(off: LevelsOff, rows: readonly Pick<LevelCount, 'row'>[] = []): boolean | 'mixed' {
  const here = rows.map(({ row }) => row).filter((row) => TOP_LEVELS.has(row)), tops = here.length ? here : [...TOP_LEVELS] as LevelRow[];
  const gone = tops.filter((row) => off.has(row)).length;
  return gone ? gone < tops.length ? 'mixed' : false : true;
}
/** How long a chart waits for its file before it says so. The file is still used if it comes later. */
const LATE_MS = 12_000;
export function useLate(waiting: boolean, attempt: unknown = 0): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!waiting) return;
    const timer = window.setTimeout(() => setLate(true), LATE_MS);
    return () => window.clearTimeout(timer);
  }, [waiting, attempt]);
  return late && waiting;
}

/**
 * The page holds two drawings of a chart: this one, which hydrates, and a still one with Max on (.max-still), which
 * a visitor who keeps Max on sees from the first paint. Once this one shows what the visitor chose, the still one goes,
 * in the same frame, and hands over the menus it had open and the focus. `off` is what this drawing leaves out: while it
 * hydrates that is still the default, whatever the visitor chose.
 */
export function useTakeOver(off: LevelsOff, ready = true): void {
  useLayoutEffect(() => {
    const root = document.documentElement, still = document.querySelector<HTMLElement>('.max-still');
    if (!ready || !isChoice(off) || 'chartLive' in root.dataset) return;
    const live = still?.previousElementSibling;
    root.dataset.chartLive = '';
    if (!still || !live) return;
    if (maxShown()) {
      const menus = live.querySelectorAll('details');
      still.querySelectorAll('details').forEach((menu, index) => { if (menu.open && menus[index]) menus[index].open = true; });
      const controls = (drawing: Element) => [...drawing.querySelectorAll<HTMLElement>('.level-tools :is(button,summary,input)')];
      controls(live)[controls(still).indexOf(document.activeElement as HTMLElement)]?.focus({ preventScroll: true });
    }
    still.remove();
  }, [off, ready]);
}
