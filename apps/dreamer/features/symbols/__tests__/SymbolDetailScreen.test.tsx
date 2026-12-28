/* @jest-environment jsdom */

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';

import { SymbolDetailScreen } from '../SymbolDetailScreen';

let mockWindow = { width: 1210, height: 834, scale: 2, fontScale: 1 };

jest.mock('react-native', () => {
  const React = jest.requireActual('react') as typeof import('react');
  const stub = jest.requireActual('@/tests/react-native-stub') as Record<string, unknown>;
  function node(tag: string) {
    return function Node({ children, testID, accessibilityRole }: {
      children?: React.ReactNode; testID?: string; accessibilityRole?: string;
    }) {
      return React.createElement(tag, { 'data-testid': testID, role: accessibilityRole === 'header' ? 'heading' : undefined }, children);
    };
  }
  return {
    ...stub, View: node('div'), ScrollView: node('div'), Text: node('span'),
    Platform: { ...(stub.Platform as object), OS: 'ios' }, useWindowDimensions: () => mockWindow,
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 32, right: 0, bottom: 20, left: 0 }) }));
jest.mock('expo-router', () => ({
  Link: { AppleZoomTarget: ({ children }: { children: React.ReactNode }) => children },
  router: { back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'water', source: 'dictionary' }),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/apps/dreamer/core/ui/MarkdownText', () => ({
  MarkdownText: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
jest.mock('@/shared/analytics/analytics', () => ({ trackProductEvent: jest.fn() }));
jest.mock('@/apps/dreamer/features/onboarding/OnboardingContext', () => ({ useOnboarding: () => ({ state: {} }) }));
jest.mock('@/apps/dreamer/features/badges/useBadgeReading', () => ({ useBadgeReading: () => undefined }));
jest.mock('@/apps/dreamer/features/guides/films/DreamFilms', () => ({ DreamFilm: () => null }));
jest.mock('@/apps/dreamer/features/symbols/ui/LivingPainting', () => ({ LivingPainting: () => null }));
jest.mock('@/apps/dreamer/features/symbols/ui/SymbolArtwork', () => ({ SymbolArtwork: () => null }));
jest.mock('@/apps/dreamer/features/symbols/useSymbolAtlas', () => ({ useSymbolAtlasEntry: () => null }));
jest.mock('@/apps/dreamer/features/symbols/useExtendedSymbolContent', () => ({
  useExtendedSymbolContent: () => ({ content: null, status: 'ready' }),
}));
jest.mock('@/apps/dreamer/features/symbols/useSymbolContent', () => ({
  useSymbolContent: () => ({ water: { shortDescription: 'Water carries feelings.', askYourself: [] } }),
}));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key, currentLang: 'en' }) }));

const PAGE = 'symbol.detail.painting.copy';

describe('SymbolDetailScreen on a tablet', () => {
  afterEach(cleanup);

  it('sets the words of the painting in a page of their own that scrolls, and back over it upright', () => {
    mockWindow = { ...mockWindow, width: 1210, height: 834 };
    const view = render(<SymbolDetailScreen />);
    // Large text can make them taller than the page: they scroll in it instead of being cut.
    expect(screen.getByTestId(PAGE).textContent).toContain('Water carries feelings.');
    expect(screen.getAllByRole('heading', { name: 'Water' })).toHaveLength(1);

    mockWindow = { ...mockWindow, width: 834, height: 1210 };
    view.rerender(<SymbolDetailScreen />);
    expect(screen.queryByTestId(PAGE)).toBeNull();
    expect(screen.getAllByText('Water carries feelings.')).toHaveLength(1);
  });
});
