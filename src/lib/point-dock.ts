/** What the card of a tapped point does on a phone, for the chart (ComparisonChart.tsx) and until it runs (first-press.ts). */
export const bringIntoView = (element: Element, block: 'nearest' | 'start'): void =>
  element.scrollIntoView({ block, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
/** A tap on any of these does its own job and leaves the card open. One on nothing in particular closes it. */
export const LEAVES_DOCK = '.point-dock,.chart-point,.observation-details,a,button,input,select,textarea,label,summary,[role="button"],[role="slider"],[role="dialog"]';
/** How far from a point a tap still means it, in pixels. */
export const TAP_REACH = 32;
