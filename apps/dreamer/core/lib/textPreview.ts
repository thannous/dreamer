/** A generated title can repeat the whole text or the start of a long story. */
export function repeatsOpening(title: string, story: string): boolean {
  const heading = title.trim();
  if (!heading) return false;
  const opening = heading.replace(/(?:…|\.{3})$/, '').trimEnd();
  return heading === story.trim() || (opening.length >= 24 && story.trimStart().startsWith(opening));
}

/**
 * The opening of a long text, cut where a reader would pause: the last paragraph break
 * before `limit` when one falls in its second half, otherwise the last space. Returns
 * null when the text is short enough to show whole (up to `limit * 1.5`, so a reader
 * never unfolds a few lines).
 */
export function previewText(text: string, limit: number): string | null {
  if (text.length <= limit * 1.5) return null;
  const head = text.slice(0, limit);
  const paragraph = head.lastIndexOf('\n\n');
  if (paragraph >= limit / 2) return head.slice(0, paragraph).trimEnd();
  const space = head.search(/\s\S*$/);
  return `${(space > 0 ? head.slice(0, space) : head).trimEnd()}…`;
}
