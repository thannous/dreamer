/**
 * The choices a reply offers when it ends on a question about a numbered list
 * ("1. **The green doors** — … Which of these feels closest?"): each item's name, so the
 * person can answer with a tap instead of typing it back. None when the reply asks
 * nothing, lists fewer than two or more than five items, or an item has no short name.
 */
const NUMBERED_ITEM = /^\s*\d{1,2}[.)]\s+(.+?)\s*$/;
const NAME_END = /\s+[—–-]\s+|:\s+/;
const MARKDOWN = /\*\*|__|[*_`]/g;
const MAX_NAME_LENGTH = 40;

export function extractReplyChoices(text: string): string[] {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const last = lines[lines.length - 1];
  if (!last || !last.endsWith('?')) return [];
  const names: string[] = [];
  for (const line of lines) {
    const match = NUMBERED_ITEM.exec(line);
    if (!match) continue;
    const name = match[1].split(NAME_END)[0].replace(MARKDOWN, '').trim().replace(/[.,;]$/, '');
    if (!name || name.length > MAX_NAME_LENGTH) return [];
    names.push(name);
  }
  return names.length >= 2 && names.length <= 5 ? names : [];
}
