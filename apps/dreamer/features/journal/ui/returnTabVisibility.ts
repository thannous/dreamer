/** Keep the round return control and its hit area clear of the title and quote. */
export function returnTabVisibility(top: number, introTop: number, introHeight: number | null) {
  'worklet';
  if (introHeight === null) return 0;
  // The button is 40 points tall. Allow for its 6-point entrance and 4-point hit slop.
  const gap = Math.max(introTop - (top + 40), top - (introTop + introHeight));
  return Math.max(0, Math.min(1, (gap - 10) / 12));
}
