/**
 * One answer per size of moment, used by every game. Short, it settles back to rest, and it never
 * holds up the next input. Motion and haptics are both off under reduced motion. No sound.
 */
import type { Moment } from '../../lib/daily-set';
import { prefersReducedMotion } from './use-play';

const BUZZ: Record<Moment, number | number[]> = { miss: 12, small: 8, medium: 20, large: [20, 40, 30] };
const POP: Record<Exclude<Moment, 'miss'>, number> = { small: 1.03, medium: 1.05, large: 1.08 };

export function feel(moment: Moment, element?: Element | null): void {
  if (typeof window === 'undefined' || prefersReducedMotion()) return;
  try { navigator.vibrate?.(BUZZ[moment]); } catch { /* no haptics here */ }
  if (!element || typeof element.animate !== 'function') return;
  // A miss gets a plain settle: no shake, no alarm.
  if (moment === 'miss') {
    element.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(3px)', offset: 0.4 }, { transform: 'translateY(0)' }], { duration: 140, easing: 'ease-out' });
    return;
  }
  element.animate([{ transform: 'scale(1)' }, { transform: `scale(${POP[moment]})`, offset: 0.35 }, { transform: 'scale(1)' }], { duration: moment === 'small' ? 110 : 150, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  if (moment === 'small') return;
  // A ring leaves the thing that was won and fades; the largest moment sends two.
  // The largest moment, a perfect or a bullseye, rings warm.
  const ring = [{ boxShadow: `0 0 0 0 ${moment === 'large' ? 'var(--play-streak)' : 'var(--ok)'}` }, { boxShadow: `0 0 0 ${moment === 'large' ? 16 : 9}px transparent` }];
  element.animate(ring, { duration: 360, easing: 'ease-out', iterations: moment === 'large' ? 2 : 1 });
}
