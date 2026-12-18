import type { SymbolLanguage } from '@/apps/dreamer/features/symbols/types';

export type DreamGuideLanguage = SymbolLanguage;

export type SymbolDreamGuideId =
  | 'most-common-dream-symbols'
  | 'scary-dream-symbols'
  | 'animal-dream-symbols'
  | 'water-dream-symbols';

export type PracticalDreamGuideId =
  | 'understand-dreams'
  | 'remember-dreams'
  | 'dream-journal'
  | 'lucid-dreaming';

export type DreamGuideId = SymbolDreamGuideId | PracticalDreamGuideId;

export interface LocalizedDreamGuideContent {
  title: string;
  metaDescription: string;
  intro: string;
  outro: string;
}

export interface LocalizedPracticalDreamGuideContent extends LocalizedDreamGuideContent {
  sections: [GuideSection, GuideSection, GuideSection, GuideSection];
}

// The four positions are also the stable bookmarks shared by all translations.
export interface GuideSection {
  heading: string;
  paragraphs: string[];
  notes?: { label: string; text: string }[];
}

export type PracticalGuideArticles = Record<PracticalDreamGuideId, LocalizedPracticalDreamGuideContent>;

interface LocalizedDreamGuideFields<TContent extends LocalizedDreamGuideContent> {
  en: TContent;
  fr: TContent;
  es: TContent;
  de: TContent;
  it: TContent;
  pt: TContent;
}

export interface SymbolDreamGuide
  extends LocalizedDreamGuideFields<LocalizedDreamGuideContent> {
  kind: 'symbols';
  id: SymbolDreamGuideId;
  symbols: string[];
}

export interface PracticalDreamGuide
  extends LocalizedDreamGuideFields<LocalizedPracticalDreamGuideContent> {
  kind: 'practical';
  id: PracticalDreamGuideId;
}

export type DreamGuide = SymbolDreamGuide | PracticalDreamGuide;

export interface DreamGuideUiCopy {
  screenTitle: string;
  screenSubtitle: string;
  dictionaryTitle: string;
  dictionaryBody: (count: number) => string;
  dictionaryCta: string;
  guideLabel: string;
  practicalLabel: string;
  symbolGuidesLabel: string;
  symbolsHeading: string;
  conclusionHeading: string;
  symbolCount: (count: number) => string;
  notFound: string;
}
