import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { moonCycleAt } from './moonLetter';

export function letterDreams(dreams: readonly DreamAnalysis[], fullMoonAt: string) {
  const { dreamsFrom, dreamsUntil } = moonCycleAt(Date.parse(fullMoonAt));
  return dreams.filter(dream => dream.id >= dreamsFrom && dream.id < dreamsUntil && dream.transcript?.trim())
    .sort((a, b) => a.id - b.id);
}

const normalize = (text: string) => text.normalize('NFC').replace(/\s+/gu, ' ').trim();

// A generated phrase is not an identifier. Link only an unambiguous verbatim match in this cycle.
export function letterSections(body: string, dreams: readonly DreamAnalysis[]) {
  const entries = dreams.map(dream => ({ dream, text: normalize(dream.transcript ?? '') }));
  const linked = new Set<number>();
  const paragraphs = body.split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);
  return paragraphs.map((text, index) => {
    const sources: DreamAnalysis[] = [];
    for (const match of text.matchAll(/«([^«»]+)»/gu)) {
      const phrase = normalize(match[1]);
      if (phrase.length < 10) continue;
      const matches = entries.filter(entry => entry.text.includes(phrase));
      if (matches.length !== 1 || linked.has(matches[0].dream.id)) continue;
      linked.add(matches[0].dream.id);
      sources.push(matches[0].dream);
    }
    return { text, sources, question: index === paragraphs.length - 1 && /[?？]$/.test(text) && text.length <= 350 };
  });
}
