// A page turn draws the neighbouring page from pictures already on the phone. The web journeys
// have no native decoding, so a plate left bare until its original is decoded passes them.
import React from 'react';
import { render } from '@testing-library/react-native-legacy';
import { expect, it, jest } from '@jest/globals';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { JournalPagePreview } from '../JournalPagePreview';

const mockEntry = 'painting|7';
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('@/apps/dreamer/features/journal/media/useDreamMedia', () => ({
  useDreamMedia: () => ({ accessScope: null, loading: false, error: false,
    imageUrl: 'file:///cache/painting', thumbnailUrl: 'file:///cache/painting', imageCacheKey: mockEntry, thumbnailCacheKey: mockEntry }),
}));
jest.mock('@/apps/dreamer/core/dream/images', () => require('@/tests/android-pictures-stub'));
jest.mock('@/apps/dreamer/features/journal/ui/JournalCoverPlate', () => ({ JournalCoverPlate: ({ picture }: any) => picture }));
jest.mock('@/apps/dreamer/core/ui/PaintingTilt', () => ({ PaintingAtRest: ({ children }: any) => children }));
jest.mock('@/apps/dreamer/features/journal/ui/SavedDreamMoment', () => ({ SavedDreamMoment: () => null, useJournalSeal: () => undefined }));
jest.mock('@/apps/dreamer/features/journal/ui/DreamAnalysisContent', () => ({ DreamAnalysisContent: () => null, DreamQuote: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalReadingLayout', () => ({ JournalReadingLayout: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPageEdges', () => ({ JournalPageEdges: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({ formatDreamDate: String, formatDreamTime: String, formatDreamStamp: String }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/shared/design/ThemeContext', () => {
  const { DarkTheme } = require('@/shared/design/journalTheme');
  return { useTheme: () => ({ mode: 'dark', ambience: 'dark', colors: DarkTheme }) };
});

it('keeps the card\'s painting beneath the original it shares its file with, neither saved again on Android', () => {
  const painting = 'supabase-storage://dream-images/user-1/painting.png';
  const dream = { id: 1, title: 'A lagoon', transcript: 'The tide rose.', chatHistory: [], dreamType: 'Symbolic Dream',
    imageUrl: painting, thumbnailUrl: painting, imageUpdatedAt: 7 } as unknown as DreamAnalysis;
  const page = render(<JournalPagePreview dream={dream} height={800} />);
  const picture = { source: { uri: 'file:///cache/painting', cacheKey: mockEntry }, cachePolicy: 'memory' };
  // The page is drawn in several passes: what counts is what it shows once they are done.
  const images = page.UNSAFE_getAllByType('ExpoImage' as unknown as React.ComponentType);
  expect(images.map((image) => image.props)).toEqual([expect.objectContaining(picture), expect.objectContaining(picture)]);
});
