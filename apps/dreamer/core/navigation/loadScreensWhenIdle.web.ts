/**
 * The site ships these screens as separate downloads. Requiring them from the root would put
 * them in the first one, so the browser keeps fetching each on its first visit.
 */
export function loadScreensWhenIdle(): () => void {
  return () => {};
}
