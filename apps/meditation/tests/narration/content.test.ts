import { isGuidedSession, lineAt, narrationFor, NARRATIONS } from '@/content/narration';
import { GUIDED_MINUTES } from '@/content/narration.types';
import { SESSIONS, SESSION_BY_ID, STORY_IDS } from '@/content/sessions';
import { PRACTICE_GOALS, SHIPPED_LANGUAGES } from '@/lib/types';

describe('narration scripts', () => {
  it('covers exactly two existing practices per goal plus the two bedtime stories', () => {
    const practices = SESSIONS.filter(({ id }) => isGuidedSession(id));
    for (const goal of PRACTICE_GOALS) {
      expect(practices.filter(({ categorySlug }) => categorySlug === goal)).toHaveLength(2);
    }
    expect(practices).toHaveLength(12);
    expect(STORY_IDS).toHaveLength(2);
    expect(isGuidedSession('free-5')).toBe(false);
    expect(isGuidedSession('toString')).toBe(false);
    expect(isGuidedSession('')).toBe(false);
  });

  it.each(SHIPPED_LANGUAGES)('has unique, contiguous, fully localised %s lines', (language) => {
    expect(NARRATIONS[language].language).toBe(language);
    const allText: string[] = [];
    for (const id of [...Object.keys(GUIDED_MINUTES), ...STORY_IDS]) {
      if (!isGuidedSession(id)) throw new Error(id);
      const lines = narrationFor(id, language);
      const duration = SESSION_BY_ID[id].durationSec;
      expect(lines[0].start).toBe(0);
      expect(lines[lines.length - 1].end).toBe(duration);
      expect(lineAt(lines, duration)).toBeUndefined();
      for (const [index, line] of lines.entries()) {
        expect(lineAt(lines, line.start)).toBe(line);
        expect(line.end).toBe(lines[index + 1]?.start ?? duration);
        expect(line.text.trim().length).toBeGreaterThan(10);
        expect(line.end - line.start).toBeGreaterThanOrEqual(20);
        allText.push(line.text);
      }
    }
    expect(new Set(allText).size).toBe(114);
    for (const id of STORY_IDS) {
      const story = narrationFor(id, language);
      expect(new Set(story.map(({ chapter }) => chapter)).size).toBe(5);
      expect(story).toHaveLength(15);
      expect(story.map(({ text }) => text)).toEqual(
        NARRATIONS[language].stories[id].flatMap(({ lines }) => lines)
      );
      expect(story.map(({ text }) => text).join(' ').split(/\s+/).length).toBeGreaterThan(200);
    }
  });
});
