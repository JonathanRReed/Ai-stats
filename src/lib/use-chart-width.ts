import { useEffect, useState, type DependencyList, type RefObject } from 'react';

/**
 * The width a chart is drawn at. Only the browser knows a frame's width, so the server draws at
 * `guess`. `measured` turns true together with the real width, in one render: put it on the frame
 * as data-measured, and with data-chart-frame the guessed drawing stays hidden until then
 * (src/styles/page.css), so the chart never paints at one size and jumps to another.
 */
export function useChartWidth(frame: RefObject<HTMLElement | null>, guess: number, min: number, deps: DependencyList = []): [number, boolean] {
  const [size, setSize] = useState({ width: guess, measured: false });
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: Math.max(min, Math.round(entry.contentRect.width)), measured: true }));
    observer.observe(element);
    return () => observer.disconnect();
    // The caller's deps say when the frame element may have changed.
  }, deps);
  return [size.width, size.measured];
}
