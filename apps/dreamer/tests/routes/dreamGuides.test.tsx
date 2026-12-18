/* @jest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@/shared/ui/DreamerBackground', () => ({ DreamerArtworkWindow: () => null, DreamerBackground: () => null }));

// These route tests cover content and navigation. Account ownership, storage and
// explicit completion are exercised by the guide-progress E2E journeys/store tests;
// loading AuthContext here would initialize unrelated native asset and auth services.
jest.mock('@/apps/dreamer/features/guides/useGuideReading', () => ({
  useGuideReading: () => ({ scope: 'guest', ready: true, entries: {}, saving: false, error: false }),
}));
jest.mock('@/apps/dreamer/features/guides/readingStore', () => ({
  updateGuideReading: jest.fn(),
  retryGuideReading: jest.fn(),
}));

afterEach(() => {
  cleanup();
  jest.clearAllMocks();
  mockGuideId = 'most-common-dream-symbols';
});

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockGuideId = 'most-common-dream-symbols';

jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({ useDreamsData: () => ({ dreams: [], loaded: true }) }));
jest.mock('@/apps/dreamer/features/guides/films/FilmPlayer', () => ({ FilmPlayer: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));

jest.mock('expo-router', () => {
  const { Children, cloneElement } = jest.requireActual('react') as typeof import('react');
  // Like the real Link with `asChild`, it hands the press to its one child.
  const Link = ({ href, children }: { href: unknown; children: React.ReactElement<{ onPress?: () => void }> }) =>
    cloneElement(Children.only(children), { onPress: () => mockPush(href) });
  Link.AppleZoom = ({ children }: { children: React.ReactNode }) => children;
  return {
    Link,
    router: { push: mockPush, back: mockBack },
    useLocalSearchParams: () => ({ id: mockGuideId }),
  };
});

jest.mock('react-native', () => jest.requireActual('@/tests/react-native-stub'));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'dark',
    colors: {
      accent: '#6f62b5',
      accentText: '#6f62b5',
      backgroundCard: '#221b3b',
      backgroundSecondary: '#2f274f',
      backgroundDark: '#0b0a12',
      divider: '#3a3357',
      textPrimary: '#fff',
      textSecondary: '#c7c2d7',
      textTertiary: '#8a8499',
      textOnAccentSurface: '#f0ecff',
    },
    shadows: { xl: {}, lg: {}, md: {}, sm: {} },
  }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ currentLang: 'en', t: (key: string) => key === 'navigation.back' ? 'Back' : key }),
}));

jest.mock('@/apps/dreamer/core/ui/useScrollIdle', () => ({
  useScrollIdle: () => ({
    isScrolling: false,
    onScrollBeginDrag: jest.fn(),
    onScrollEndDrag: jest.fn(),
    onMomentumScrollBegin: jest.fn(),
    onMomentumScrollEnd: jest.fn(),
  }),
}));

jest.mock('@/apps/dreamer/core/ui/ScrollPerfContext', () => ({
  ScrollPerfProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/shared/ui/AtmosphericBackground', () => ({
  AtmosphericBackground: () => null,
}));

jest.mock('@/apps/dreamer/core/ui/GlassCard', () => ({
  FlatGlassCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const { default: DreamGuideDetailScreen } = require('@/app/dream-guide/[id]');
const { PRACTICAL_DREAM_GUIDES } = require('@/data/practicalDreamGuides') as typeof import('@/data/practicalDreamGuides');

describe('dream guide routes', () => {
  // Directory rendering and navigation are covered by tools/e2e/tests/dreamer-dream-guides.web.e2e.ts.
  it.each(PRACTICAL_DREAM_GUIDES.map((guide) => [guide.id, guide] as const))(
    'renders the general guide %s with its own film, four bookmarks and the full examples',
    (id: string, guide: (typeof PRACTICAL_DREAM_GUIDES)[number]) => {
      mockGuideId = id;
      render(<DreamGuideDetailScreen />);

      expect(screen.getByText(guide.en.title)).toBeTruthy();
      expect(screen.getAllByTestId(/dream-guide-point-/).map((point) => point.textContent))
        .toEqual(guide.en.sections.map(section => section.paragraphs[0]));
      const films = { 'understand-dreams': 'exam', 'remember-dreams': 'memory', 'dream-journal': 'patterns', 'lucid-dreaming': 'awakening' };
      expect(screen.getAllByTestId(/^dream-guide-point-/)).toHaveLength(4);
      expect(screen.getAllByTestId(/^film\.open\./)).toHaveLength(1);
      const film = screen.getByTestId(`film.open.${films[guide.id]}`);
      const second = guide.en.sections[1];
      expect(screen.getByText(second.heading).compareDocumentPosition(film)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(film.compareDocumentPosition(screen.getByText(second.paragraphs[0]))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      for (const section of guide.en.sections) {
        expect(screen.getByText(section.heading)).toBeTruthy();
        for (const paragraph of section.paragraphs) expect(screen.getByText(paragraph)).toBeTruthy();
        for (const note of section.notes ?? []) expect(screen.getByText(note.text)).toBeTruthy();
      }
    },
  );

  it('opens the existing symbol detail from a guide with the guide analytics source', () => {
    render(<DreamGuideDetailScreen />);

    expect(screen.getByText('Most common dream symbols: 20 meanings with examples')).toBeTruthy();

    fireEvent.click(screen.getByText('Water'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/symbol-detail/[id]',
      params: { id: 'water', source: 'guide' },
    });
  });
});
