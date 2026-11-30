import React from 'react';
import { View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { JournalCompactRow } from '@/apps/dreamer/features/journal/ui/JournalCompactRow';
import { getDreamThumbnailUri } from '@/apps/dreamer/core/dream/images';
import { thumbnailFailures } from '@/apps/dreamer/features/journal/media/thumbnailFailureCache';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

// Like the real hook in thumbnail mode: the original resolves only once a row asks for it.
const mockLoadOriginal = jest.fn();
let mockOriginalUrl = '';
let mockThumbnailUrl = '';
jest.mock('@/apps/dreamer/features/journal/media/useDreamMedia', () => ({
  useDreamMedia: () => ({
    accessScope: null,
    imageUrl: mockOriginalUrl,
    thumbnailUrl: mockThumbnailUrl,
    loadOriginal: mockLoadOriginal,
    loading: false,
    error: false,
  }),
}));
jest.mock('@/shared/platform/env', () => ({ isMockModeEnabled: () => true }));
// The painting is a native view: a host view keeps its source and error callback inspectable.
jest.mock('expo-image', () => {
  const { View: MockView } = require('react-native');
  return { Image: (props: any) => <MockView testID="compact-image" {...props} /> };
});
jest.mock('@/shared/ui/icon-symbol', () => {
  const { View: MockView } = require('react-native');
  return { IconSymbol: ({ name }: { name: string }) => <MockView testID={`icon-${name}`} /> };
});
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ mode: 'dark', colors: {} }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    accent: { soft: '#fff', text: '#fff' },
    text: { secondary: '#aaa' },
    status: { warning: { text: '#f80' }, danger: { text: '#f00' } },
  }),
}));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/apps/dreamer/features/journal/cardPictures', () => ({ getCardPictureKey: () => 'key', rememberCardPicture: () => {} }));

const THUMB = 'https://cdn.example/dream-thumb.webp';
const ORIGINAL = 'https://cdn.example/dream.webp';
const dream = {
  id: 1_700_000_000_000,
  title: 'Blue room',
  transcript: 'A blue room',
  interpretation: '',
  shareableQuote: '',
  imageUrl: ORIGINAL,
  thumbnailUrl: THUMB,
  chatHistory: [],
  dreamType: 'Symbolic Dream',
  isAnalyzed: true,
  analyzedAt: 1,
  isFavorite: false,
} as unknown as DreamAnalysis;

const shownSource = () => {
  const image = screen.queryByTestId('compact-image');
  return image ? (image.props.source?.uri as string) : null;
};

describe('JournalCompactRow', () => {
  const onPress = jest.fn();
  const onToggleFavorite = jest.fn();
  // The mocked media hook holds no state: a fresh copy of the dream re-renders the memoised row,
  // as the real hook does when its links resolve.
  const row = (sectionLabel?: string) => (
    <View>
      <JournalCompactRow dream={{ ...dream }} dateLabel="14 nov." sectionLabel={sectionLabel} onPress={onPress}
        onToggleFavorite={onToggleFavorite} testID="row" />
    </View>
  );

  beforeEach(() => {
    jest.useFakeTimers();
    thumbnailFailures.clear();
    thumbnailFailures.setScope(null);
    mockLoadOriginal.mockClear();
    onPress.mockClear();
    onToggleFavorite.mockClear();
    mockOriginalUrl = '';
    mockThumbnailUrl = THUMB;
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('opens the dream and toggles the favourite from two separate buttons, each named', async () => {
    await render(row('November 2023'));

    expect(screen.getByRole('header', { name: 'November 2023' })).toBeTruthy();
    const open = screen.getByRole('button', { name: /^Blue room, 14 nov\./ });
    const favorite = screen.getByRole('button', { name: 'journal.badge.favorite' });
    expect(favorite.props.accessibilityState).toEqual({ selected: false });

    await fireEvent.press(favorite);
    expect(onToggleFavorite).toHaveBeenCalledWith(dream);
    expect(onPress).not.toHaveBeenCalled();

    await fireEvent.press(open);
    expect(onPress).toHaveBeenCalledWith(dream);
  });

  // A thumbnail that failed in another row (or before the list remounted) must not leave this
  // one on the moon: the row asks for the original it has not resolved.
  it('asks for the original when it mounts after the thumbnail failed elsewhere', async () => {
    // The row keys failures by the thumbnail it shows, cache version included.
    thumbnailFailures.record(null, getDreamThumbnailUri({ ...dream, thumbnailUrl: THUMB, imageUrl: '' })!.trim());
    const view = await render(row());
    expect(mockLoadOriginal).toHaveBeenCalled();

    mockOriginalUrl = ORIGINAL;
    await view.rerender(row());
    expect(shownSource()).toContain(ORIGINAL);
  });

  it('falls back to the original, then retries a link that failed once it is refreshed', async () => {
    const view = await render(row());
    expect(shownSource()).toContain(THUMB);
    await fireEvent(screen.getByTestId('compact-image'), 'error');
    expect(mockLoadOriginal).toHaveBeenCalled();

    mockOriginalUrl = ORIGINAL;
    await view.rerender(row());
    await fireEvent(screen.getByTestId('compact-image'), 'error');
    expect(shownSource()).toBeNull();
    expect(screen.getByTestId('icon-moon.stars.fill')).toBeTruthy();

    // A refreshed signed link is a new source: it loads instead of keeping the moon.
    mockOriginalUrl = `${ORIGINAL}?token=2`;
    await view.rerender(row());
    expect(shownSource()).toContain('token=2');
  });

  it('tries the thumbnail again once the failure cache forgets it', async () => {
    await render(row());
    await fireEvent(screen.getByTestId('compact-image'), 'error');
    expect(shownSource() ?? '').not.toContain(THUMB);

    await act(() => { jest.advanceTimersByTime(thumbnailFailures.ttlMs); });
    expect(shownSource()).toContain(THUMB);
  });
});
