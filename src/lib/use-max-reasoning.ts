import { useLayoutEffect, useSyncExternalStore } from 'react';
import { maxMixed, maxShown, onMaxChange } from './max-reasoning-setting';

const subscribe = (run: () => void) => onMaxChange(run);
/** False in the server's HTML and while it hydrates, then the visitor's choice. */
export const useMaxShown = (): boolean => useSyncExternalStore(subscribe, maxShown, () => false);
/** True when only one of Max and Persistent is on. */
export const useMaxMixed = (): boolean => useSyncExternalStore(subscribe, maxMixed, () => false);

/**
 * The page holds two drawings of a chart: this one, which hydrates, and a still one with Max on (.max-still), which
 * a visitor who keeps Max on sees from the first paint. Once this one shows what the visitor chose, the still one goes,
 * in the same frame, and hands over the menus it had open and the focus. `maxOn` is what this drawing shows.
 */
export function useTakeOver(maxOn: boolean, ready = true): void {
  useLayoutEffect(() => {
    const root = document.documentElement, still = document.querySelector<HTMLElement>('.max-still');
    if (!ready || maxOn !== maxShown() || 'chartLive' in root.dataset) return;
    const live = still?.previousElementSibling;
    root.dataset.chartLive = '';
    if (!still || !live) return;
    if (maxOn) {
      const menus = live.querySelectorAll('details');
      still.querySelectorAll('details').forEach((menu, index) => { if (menu.open && menus[index]) menus[index].open = true; });
      if (document.activeElement?.matches('.max-still .max-toggle')) live.querySelector<HTMLElement>('.max-toggle')?.focus({ preventScroll: true });
    }
    still.remove();
  }, [maxOn, ready]);
}
