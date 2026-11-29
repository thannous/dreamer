import {
  getDreamGuideSymbols,
  getImportantDreamGuides,
} from '@/apps/dreamer/features/guides/service';

describe('dreamGuideService', () => {

  it('resolves every referenced symbol to the existing app dictionary', () => {
    for (const guide of getImportantDreamGuides()) {
      expect(getDreamGuideSymbols(guide)).toHaveLength(guide.symbols.length);
    }
  });
});
