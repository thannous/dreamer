/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, render, type RenderResult } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { JournalPagePreview } from '@/apps/dreamer/features/journal/ui/JournalPagePreview';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

let mockSpread: { spine: number; width: number } | null = null;
let mockLaidOut: (() => void) | undefined;
const mockPictures: { recyclingKey?: string; uri?: string }[] = [];

jest.mock('react-native', () => {
  const actual = jest.requireActual('../../../../../../tests/react-native-stub') as Record<string, unknown>;
  return {
    ...actual,
    View: ({ children, ref, onLayout }: { children?: React.ReactNode; ref?: React.Ref<HTMLDivElement>; onLayout?: () => void }) => {
      if (ref && onLayout) mockLaidOut = onLayout;
      return <div ref={ref}>{children}</div>;
    },
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-image', () => ({
  Image: ({ source, recyclingKey }: { source?: { uri: string }; recyclingKey?: string }) => { mockPictures.push({ uri: source?.uri, recyclingKey }); return null; },
}));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('expo-router', () => ({ router: {} }));
jest.mock('expo-font', () => ({ isLoaded: () => true }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'light', ambience: 'light', shadows: {} }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({ accent: {}, status: { danger: {} } }),
}));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key, currentLang: 'en' }) }));
jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({ formatDreamDate: () => '', formatDreamTime: () => '', formatDreamStamp: () => '' }),
}));
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({ useDreamsData: () => ({ dreams: [] }) }));
jest.mock('@/apps/dreamer/features/journal/media/useDreamMedia', () => ({
  useDreamMedia: (dream: DreamAnalysis) => ({ imageUrl: dream.imageUrl, error: false }),
}));
jest.mock('@/apps/dreamer/features/journal/media/useDreamCoverPlaceholder', () => ({
  useDreamCoverPlaceholder: (dream: DreamAnalysis) => (dream.imageUrl ? { uri: `${dream.imageUrl}?card` } : null),
}));
jest.mock('@/apps/dreamer/features/journal/ui/useJournalSpread', () => ({ useJournalSpread: () => mockSpread }));
jest.mock('@/apps/dreamer/features/journal/ui/SavedDreamMoment', () => ({
  READING_SEAL_SCALE: 1, useJournalSeal: () => null, SavedDreamMoment: () => <hr data-block="seal" />,
}));
jest.mock('@/apps/dreamer/features/journal/share/JournalSealShare', () => ({ JournalSealShare: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalCoverPlate', () => ({
  JournalCoverPlate: ({ picture }: { picture: React.ReactNode }) => picture,
}));
jest.mock('@/apps/dreamer/core/ui/PaintingTilt', () => ({ PaintingAtRest: ({ children }: React.PropsWithChildren) => children }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalRunningHead', () => ({ JournalRunningHead: () => null, RUNNING_HEAD_GAP: 20, RUNNING_HEAD_HEIGHT: 44 }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPageEdges', () => ({ JournalPageEdges: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalEditLink', () => ({ JournalEditLink: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalFolio', () => ({ JournalFolio: ({ folio }: { folio?: number }) => <hr data-block={`folio ${folio}`} /> }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalBook', () => ({
  ...(jest.requireActual('@/apps/dreamer/features/journal/ui/JournalBook') as Record<string, unknown>),
  BookProse: ({ text }: { text: string }) => <hr data-block={text} />,
}));
jest.mock('@/apps/dreamer/core/ui/MarkdownText', () => ({ MarkdownText: ({ children }: { children: string }) => <hr data-block={children} /> }));
jest.mock('@/apps/dreamer/features/journal/story/DreamSymbolConstellation', () => ({ DreamSymbolConstellation: () => null, MAX_CONSTELLATION_STARS: 5 }));
jest.mock('@/apps/dreamer/features/journal/symbols/DreamSymbolEntry', () => ({ DreamSymbolEntry: () => <hr data-block="symbol" /> }));
jest.mock('@/apps/dreamer/features/journal/symbols/DreamSymbolSheet', () => ({ DreamSymbolSheet: () => null }));
jest.mock('@/apps/dreamer/features/symbols/links', () => ({
  getSymbolIndex: () => ({}), isNewPersonalSymbol: () => false,
  readingSymbols: (symbols: { name: string }[] = []) => symbols.map((insight) => ({ insight, linked: undefined })),
}));

const PAGE = 850;
/** Where the text starts, under the plate. */
const TOP = 600;
const heights: Record<string, number> = { 'a short story': 90, 'a long story': 400, 'a reading': 300, 'a line': 60, seal: 240 };
const dream = (id: number, transcript: string, reading?: string) => ({
  id, title: `Dream ${id}`, transcript, interpretation: reading, imageUrl: `file:///${id}.webp`,
  ...(reading ? { isAnalyzed: true, analysisStatus: 'done', symbols: [{ name: 'Sea', meaning: '' }] } : {}),
} as DreamAnalysis);
const drawn = () => [...document.querySelectorAll('[data-block]')].map((node) => node.getAttribute('data-block'));

let view: RenderResult | undefined;
const box = (key: string, get: (node: HTMLElement) => number) => (
  jest.spyOn(HTMLElement.prototype, key as 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return get(this); }));
/** What is drawn at once, before any event of its layout comes. */
const paint = (page: DreamAnalysis, height = PAGE) => {
  const preview = <JournalPagePreview dream={page} folio={7} height={height} />;
  if (view) view.rerender(preview);
  else view = render(preview);
  return drawn();
};

beforeEach(() => {
  mockSpread = null;
  mockPictures.length = 0;
  view = undefined;
  box('offsetTop', () => TOP);
  box('offsetHeight', (node) => [...node.querySelectorAll('[data-block]')]
    .reduce((height, block) => height + (heights[block.getAttribute('data-block') ?? ''] ?? 50), 0));
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe('JournalPagePreview', () => {
  it('draws only the story when it runs past the foot of the page', () => {
    expect(paint(dream(1, 'a long story', 'a reading'))).toEqual(['a long story']);
  });

  it('draws what follows a story that leaves room, as far as the page shows it', () => {
    expect(paint(dream(1, 'a short story', 'a reading'))).toEqual(['a short story', 'a reading']);
    expect(paint(dream(2, 'a short story'))).toEqual(['a short story', 'seal']);
  });

  it('draws the page down to its number when all of it shows', () => {
    expect(paint(dream(1, 'a short story', 'a line'))).toEqual(['a short story', 'a line', 'seal', 'symbol', 'folio 7']);
    expect(paint(dream(2, 'a short story'), 1100)).toEqual(['a short story', 'seal', 'folio 7']);
  });

  it('draws as much of the right-hand page of two', () => {
    mockSpread = { spine: 500, width: 1000 };
    expect(paint(dream(1, 'a short story', 'a reading'))).toEqual(['a short story', 'a reading']);
  });

  it('goes on when its text comes to take less room, and starts over with another dream', () => {
    const page = dream(1, 'a long story', 'a reading');
    paint(page);
    heights['a long story'] = 90;
    act(() => mockLaidOut?.());
    heights['a long story'] = 400;
    expect(drawn()).toEqual(['a long story', 'a reading']);

    expect(paint(dream(2, 'a long story', 'a reading'))).toEqual(['a long story']);
  });

  it('never keeps the painting of the page it showed before', () => {
    paint(dream(1, 'a long story'));
    paint(dream(2, 'a long story'));
    expect(mockPictures.map(({ uri, recyclingKey }) => `${uri} ${recyclingKey}`)).toEqual([
      'file:///1.webp?card 1', expect.stringMatching(/^file:\/\/\/1\.webp.* 1$/),
      'file:///2.webp?card 2', expect.stringMatching(/^file:\/\/\/2\.webp.* 2$/),
    ]);
  });
});
