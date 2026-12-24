export function gapText(gap: number | null) {
  if (gap === null) return 'Gap unavailable';
  if (gap === 0) return 'At list price';
  const percent = Math.abs(gap) * 100;
  const amount = percent < 0.1 ? '<0.1' : Number(percent.toFixed(1));
  return `${amount}% ${gap > 0 ? 'below' : 'above'} list`;
}

/** Cents, and two figures below ten cents, where cents alone would print two prices as one. */
export const routeMoney = (value: number): string => `$${value > 0 && value < 0.1 ? value.toPrecision(2) : value.toFixed(2)}`;
