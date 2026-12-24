/** How a route's price compares with the lab's own: "60% less", "12.5% more" or "Same". */
export function gapText(gap: number): string {
  if (gap === 0) return 'Same';
  const percent = Math.abs(gap) * 100;
  return `${percent < 0.1 ? '<0.1' : Number(percent.toFixed(1))}% ${gap > 0 ? 'less' : 'more'}`;
}
