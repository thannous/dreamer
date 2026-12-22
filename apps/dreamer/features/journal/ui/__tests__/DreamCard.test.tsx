/* @jest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { getDreamImageVersion, withCacheBuster } from '@/apps/dreamer/core/dream/images';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

let mockMode: 'light' | 'dark' = 'dark';
let mockMediaPending = false;
let mockTranscriptHeight = 0;
let mockCardWidth = 240;
const mockIsMockModeEnabled = jest.fn(() => false);

jest.mock('@/apps/dreamer/features/journal/media/useDreamMedia', () => ({ useDreamMedia: (dream: any) => ({ imageUrl: mockMediaPending ? undefined : dream.imageUrl, thumbnailUrl: mockMediaPending ? undefined : dream.thumbnailUrl, loadOriginal: () => {}, loading: mockMediaPending, error: false }) }));

jest.mock('@/apps/dreamer/core/dream/images', () => require('@/tests/android-pictures-stub'));

jest.mock('@/shared/platform/env', () => ({
  isMockModeEnabled: () => mockIsMockModeEnabled(),
}));

jest.mock('react-native', () => {
  const React = require('react');
  return {
    Platform: {
      OS: 'web',
      select: (options: Record<string, unknown>) => options.web ?? options.default,
    },
    Pressable: ({
      children,
      onPress,
      testID,
      accessibilityLabel,
      accessibilityState,
    }: {
      children?: React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      accessibilityState?: { expanded?: boolean };
    }) => (
      <button data-testid={testID} onClick={onPress} aria-label={accessibilityLabel} aria-expanded={accessibilityState?.expanded}>
        {typeof children === 'function' ? children({ pressed: false }) : children}
      </button>
    ),
    StyleSheet: { create: (styles: Record<string, unknown>) => styles },
    // The seal of a dream without a painting is drawn, not read.
    Image: () => null,
    Dimensions: { get: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }) },
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
    Text: ({ children, testID, onLayout, numberOfLines }: { children?: React.ReactNode; testID?: string; onLayout?: (event: unknown) => void; numberOfLines?: number }) => {
      React.useLayoutEffect(() => {
        if (testID?.startsWith('journal.measure.')) onLayout?.({ nativeEvent: { layout: { width: mockCardWidth, height: mockTranscriptHeight } } });
      }, [onLayout, testID]);
      return <span data-testid={testID} data-visible-lines={numberOfLines}>{children}</span>;
    },
    View: ({ children, testID, onLayout }: { children?: React.ReactNode; testID?: string; onLayout?: (event: unknown) => void }) => {
      // The arrow beside the dream's last line waits for the height of the labels below it.
      React.useLayoutEffect(() => {
        onLayout?.({ nativeEvent: { layout: { x: 16, y: 60, width: mockCardWidth, height: 66 } } });
      }, [onLayout]);
      return <div data-testid={testID}>{children}</div>;
    },
  };
});

jest.mock('react-native-reanimated', () => {
  const Animated = {
    View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    createAnimatedComponent: (Component: any) => Component,
  };

  return {
    __esModule: true,
    default: Animated,
    // `PressableScale` (via `shared/ui/motion`) reads these at module scope.
    createAnimatedComponent: (Component: any) => Component,
    cubicBezier: (...points: number[]) => `cubic-bezier(${points.join(', ')})`,
    Easing: { bezier: () => (value: unknown) => value },
    useReducedMotion: () => false,
    // The cover's scroll parallax is visual only.
    useAnimatedStyle: () => ({}),
  };
});

jest.mock('expo-image', () => ({
  Image: ({ source, onError, cachePolicy, transition }: {
    source?: { uri?: string } | string; onError?: () => void; cachePolicy?: string; transition?: { duration: number };
  }) => {
    const uri = typeof source === 'string' ? source : source?.uri;
    return <img data-testid="dream-image" data-src={uri} data-kept={cachePolicy} data-fade={transition?.duration} onError={onError} />;
  },
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    mode: mockMode,
    ambience: mockMode,
    colors: {
      backgroundCard: '#111',
      backgroundSecondary: '#222',
      textPrimary: '#fff',
      textSecondary: '#aaa',
      textTertiary: '#666',
      accent: '#6b5a8e',
      accentText: '#c4b5fd',
      textOnAccentSurface: '#fff',
      tags: {
        surreal: '#6b5a8e',
        mystical: '#5d4b7a',
        calm: '#4a6fa5',
        noir: '#3d3d5c',
      },
    },
    shadows: { sm: {}, md: {}, lg: {}, xl: {} },
  }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('@/shared/design/theme', () => ({
  Fonts: {
    outfit: {
      regular: 'Outfit-Regular',
      medium: 'Outfit-Medium',
    },
    lora: {
      bold: 'Lora-Bold',
    },
  },
  GlassCardTokens: {
    borderWidth: 1,
    getBackground: (backgroundCard: string) => backgroundCard,
  },
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: () => <div data-testid="icon-symbol" />,
}));

describe('DreamCard image fallback', () => {
  afterEach(() => {
    cleanup();
    mockMode = 'dark';
    mockIsMockModeEnabled.mockReturnValue(false);
    mockTranscriptHeight = 0;
  });

  it.each(['light', 'dark'] as const)('places the heading on the reading surface in %s', (mode: 'light' | 'dark') => {
    mockMode = mode;
    const { DreamCard } = require('../DreamCard');
    const dream: DreamAnalysis = { id: 1458, title: 'The lagoon', transcript: 'The tide was rising.', imageUrl: 'https://example.com/lagoon.webp',
      chatHistory: [], dreamType: 'Symbolic Dream', interpretation: '', shareableQuote: '' };
    render(<DreamCard dream={dream} testID="lagoon" onPress={jest.fn()} />);
    const title = screen.getByTestId('journal.title.lagoon');
    const painting = screen.getByTestId('journal.painting.lagoon');
    const text = screen.getByTestId('journal.text.lagoon');
    expect(painting.contains(title)).toBe(false);
    expect(text.contains(title)).toBe(mode === 'dark');
    expect(Boolean(title.compareDocumentPosition(painting) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(mode === 'light');
    expect(screen.getAllByTestId('journal.date.lagoon')).toHaveLength(1);
  });

  it('keeps using the full image after a thumbnail error and remount', async () => {
    const { DreamCard } = require('../DreamCard');
    const dream: DreamAnalysis = {
      id: 1456,
      transcript: 'dream transcript',
      title: 'Dream title',
      interpretation: 'Dream interpretation',
      shareableQuote: 'Dream quote',
      imageUrl: 'https://example.com/full.jpg',
      thumbnailUrl: 'https://example.com/thumb.jpg',
      chatHistory: [],
      dreamType: 'Symbolic Dream',
    };
    const version = getDreamImageVersion(dream);
    const expectedThumbnail = withCacheBuster(dream.thumbnailUrl!, version);
    const expectedFull = withCacheBuster(dream.imageUrl, version);

    const { unmount } = render(<DreamCard dream={dream} onPress={jest.fn()} />);

    expect(screen.getByTestId('dream-image').getAttribute('data-src')).toBe(expectedThumbnail);

    fireEvent.error(screen.getByTestId('dream-image'));

    expect(screen.getByTestId('dream-image').getAttribute('data-src')).toBe(expectedFull);

    unmount();
    render(<DreamCard dream={dream} onPress={jest.fn()} />);

    expect(screen.getByTestId('dream-image').getAttribute('data-src')).toBe(expectedFull);
  });

  it('shows the original painting when the stored thumbnail is an uploaded square', () => {
    const { DreamCard } = require('../DreamCard');
    // The 320 px square would be cropped and enlarged in the card's 9:16 frame.
    const dream: DreamAnalysis = {
      id: 1457,
      transcript: 'dream transcript',
      title: 'Dream title',
      interpretation: 'Dream interpretation',
      shareableQuote: 'Dream quote',
      imageUrl: 'supabase-storage://dream-images/user-1/dream-42.webp',
      thumbnailUrl: 'supabase-storage://dream-images/user-1/dream-42-thumb.webp',
      chatHistory: [],
      dreamType: 'Symbolic Dream',
    };

    render(<DreamCard dream={dream} onPress={jest.fn()} />);

    const version = getDreamImageVersion(dream);
    expect(screen.getByTestId('dream-image').getAttribute('data-src')).toBe(withCacheBuster(dream.imageUrl, version));
    // An original that cannot load leaves the square rather than no painting at all.
    fireEvent.error(screen.getByTestId('dream-image'));
    expect(screen.getByTestId('dream-image').getAttribute('data-src')).toBe(withCacheBuster(dream.thumbnailUrl!, version));
  });

  it('keeps a square thumbnail when the original is not available', () => {
    const { DreamCard } = require('../DreamCard');
    // Offline, only the thumbnail may be cached.
    const dream = { id: 1459, transcript: 'dream transcript', title: 'Dream title', chatHistory: [], imageUrl: '',
      thumbnailUrl: 'supabase-storage://dream-images/user-1/dream-43-thumb.webp' } as unknown as DreamAnalysis;

    render(<DreamCard dream={dream} onPress={jest.fn()} />);

    expect(screen.getByTestId('dream-image').getAttribute('data-src'))
      .toBe(withCacheBuster(dream.thumbnailUrl!, getDreamImageVersion(dream)));
  });

  it('draws a painting stored on an Android phone without saving it again or fading it in', () => {
    const { DreamCard } = require('../DreamCard');
    const dream = { id: 1460, transcript: 'dream transcript', title: 'Dream title', chatHistory: [],
      imageUrl: 'file:///cache/painting', thumbnailUrl: 'file:///cache/painting' } as unknown as DreamAnalysis;
    render(<DreamCard dream={dream} onPress={jest.fn()} />);
    expect(screen.getByTestId('dream-image').dataset).toMatchObject({ kept: 'memory', fade: '0' });
  });

  it('hides sync badges in mock mode because mock dreams are local only', () => {
    mockIsMockModeEnabled.mockReturnValue(true);
    const { DreamCard } = require('../DreamCard');
    const dream: DreamAnalysis = {
      id: 1458,
      transcript: 'dream transcript',
      title: 'Dream title',
      interpretation: 'Dream interpretation',
      shareableQuote: 'Dream quote',
      imageUrl: '',
      chatHistory: [],
      dreamType: 'Symbolic Dream',
      syncState: 'pending',
    };

    render(<DreamCard dream={dream} onPress={jest.fn()} />);

    expect(screen.queryByText('journal.badge.sync_pending')).toBeNull();
  });
});

it('keeps one visible copy of the opening on a card, including a short dream', () => {
  const { DreamCard } = require('../DreamCard');
  const opening = 'Un verger de verre chante quand le vent passe.';
  const dream: DreamAnalysis = { id: 1456, title: opening, transcript: opening,
    dreamType: 'Symbolic Dream', interpretation: '', shareableQuote: '', imageUrl: '', chatHistory: [] };
  const props = { testID: 'single', onPress: jest.fn() };
  const { rerender } = render(<DreamCard {...props} dream={dream} />);
  // The other copy measures line breaks off screen. Neither is a second heading.
  const visibleCopies = (text: string) => screen.queryAllByText(text).filter(node => node.dataset.testid !== 'journal.measure.single');
  expect(visibleCopies(opening)).toEqual([screen.getByTestId('journal.preview.single')]);
  rerender(<DreamCard {...props} dream={{ ...dream, title: 'Un phare.', transcript: 'Un phare.' }} />);
  expect(visibleCopies('Un phare.')).toHaveLength(1);
  rerender(<DreamCard {...props} dream={{ ...dream, title: 'Un verger de verre chante…' }} />);
  expect(visibleCopies('Un verger de verre chante…')).toHaveLength(0);
  rerender(<DreamCard {...props} dream={{ ...dream, title: 'Le verger' }} />);
  expect(visibleCopies('Le verger')).toHaveLength(1);
  expect(visibleCopies(opening)).toHaveLength(1);
});

it('unfolds short text that wraps past three lines and collapses a recycled dream', () => {
  const { DreamCard } = require('../DreamCard');
  // Native text layout/recycling are not exercised by the browser image-fallback journey.
  mockTranscriptHeight = 88;
  const dream: DreamAnalysis = { id: 1456, transcript: 'A blue door.\nA stair.\nA cloud.\nI wake.',
    title: 'First dream', dreamType: 'Symbolic Dream', interpretation: '', shareableQuote: '', imageUrl: '', chatHistory: [] };
  const props = { onPress: jest.fn(), testID: 'reading' };
  const { rerender } = render(<DreamCard {...props} dream={dream} />);
  // A covered card gets a zero-width measurement while the detail route is open.
  mockCardWidth = 0;
  mockTranscriptHeight = 22;
  rerender(<DreamCard {...props} dream={{ ...dream, title: 'Covered' }} />);
  expect(screen.getByRole('button', { name: 'journal.card.expand' })).toBeTruthy();
  mockCardWidth = 240;
  mockTranscriptHeight = 88;
  rerender(<DreamCard {...props} dream={dream} />);
  fireEvent.click(screen.getByRole('button', { name: 'journal.card.expand' }));
  expect(screen.getByRole('button', { name: 'journal.card.collapse' }).getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByTestId('journal.preview.reading').getAttribute('data-visible-lines')).toBeNull();
  rerender(<DreamCard {...props} dream={{ ...dream, id: 1457, title: 'Second dream' }} />);
  expect(screen.getByRole('button', { name: 'journal.card.expand' }).getAttribute('aria-expanded')).toBe('false');
  expect(screen.getByTestId('journal.preview.reading').getAttribute('data-visible-lines')).toBe('3');
  // The card keeps its last verdict across recycles: a short dream measured next drops the arrow.
  mockTranscriptHeight = 44;
  rerender(<DreamCard {...props} dream={{ ...dream, id: 1458, title: 'Short dream', transcript: 'A door.' }} />);
  expect(screen.queryByRole('button', { name: 'journal.card.expand' })).toBeNull();
  // The dream unfolded first comes back to this card folded.
  mockTranscriptHeight = 88;
  rerender(<DreamCard {...props} dream={dream} />);
  expect(screen.getByRole('button', { name: 'journal.card.expand' }).getAttribute('aria-expanded')).toBe('false');
  expect(screen.getByTestId('journal.preview.reading').getAttribute('data-visible-lines')).toBe('3');
  mockTranscriptHeight = 0;
  cleanup();
});


it('keeps its image frame, title and navigation available while signing is pending', () => {
  const { DreamCard } = require('../DreamCard');
  mockMediaPending = true;
  const onPress = jest.fn();
  const dream = { id: 73, title: 'Readable immediately', transcript: 'Saved text', imageUrl: 'supabase-storage://dream-images/A/image', chatHistory: [] } as unknown as DreamAnalysis;
  const { rerender } = render(<DreamCard dream={dream} onPress={onPress} testID="pending-card" />);
  const frame = screen.getByTestId('dream-image').parentElement;
  expect(screen.getByText('Readable immediately')).toBeTruthy();
  expect(screen.getByTestId('dream-image').getAttribute('data-src')).toBeNull();
  fireEvent.click(screen.getByTestId('pending-card'));
  expect(onPress).toHaveBeenCalledWith(dream);
  mockMediaPending = false;
  rerender(<DreamCard dream={{ ...dream, imageUrl: 'https://signed/image' }} onPress={onPress} testID="pending-card" />);
  expect(screen.getByTestId('dream-image').parentElement).toBe(frame);
});
