import { useLayoutEffect, useState } from 'react';

/** Length of the reveal: the number counts up while its dot travels. Matches --play-reveal-ms in play.css. */
export const REVEAL_MS = 400;

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** Counts from `from` to `to` over the reveal once `run` is true. Under reduced motion the value is simply there. */
export function useCountUp(to: number, run: boolean, from = 0): number {
  const [value, setValue] = useState<number | null>(null);
  // Before paint, so the final number never flashes ahead of the count.
  useLayoutEffect(() => {
    if (!run || prefersReducedMotion()) { setValue(null); return; }
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - started) / REVEAL_MS));
      setValue(progress < 1 ? from + (to - from) * (1 - (1 - progress) ** 3) : null);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    setValue(from);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, run, from]);
  return value ?? to;
}

/** A small side-to-side "no". Nothing under reduced motion. */
export function shake(element: Element | null): void {
  if (!element || prefersReducedMotion() || typeof element.animate !== 'function') return;
  element.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 260, easing: 'ease-out' });
}

/** After "Play another", bring the new round's chart back into view if the player had scrolled past it. */
export function showRound(element: HTMLElement | null): void {
  if (element && element.getBoundingClientRect().top < 0) element.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}
