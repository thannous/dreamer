import {
  getGeneralDreamGuides,
  getDreamGuideSymbols,
  getImportantDreamGuides,
} from '@/apps/dreamer/features/guides/service';

describe('dreamGuideService', () => {

  it.each(['fr', 'en', 'es', 'it', 'de', 'pt'] as const)('keeps four full, bookmarkable chapters per guide in %s', language => {
    const guides = getGeneralDreamGuides();
    expect(guides).toHaveLength(4);
    for (const guide of guides) {
      const { sections } = guide[language];
      expect(sections).toHaveLength(4);
      expect(new Set(sections.map(section => section.heading)).size).toBe(4);
      for (const { heading, paragraphs } of sections) {
        expect(heading.trim()).not.toBe('');
        expect(paragraphs.length).toBeGreaterThan(0);
        for (const text of paragraphs) expect(text.trim()).not.toBe('');
      }
      if (guide.id === 'remember-dreams' || guide.id === 'dream-journal') {
        expect(sections.flatMap(section => section.notes ?? [])).toHaveLength(2);
      }
    }
  });

  it('resolves every referenced symbol to the existing app dictionary', () => {
    for (const guide of getImportantDreamGuides()) {
      expect(getDreamGuideSymbols(guide)).toHaveLength(guide.symbols.length);
    }
  });
});
