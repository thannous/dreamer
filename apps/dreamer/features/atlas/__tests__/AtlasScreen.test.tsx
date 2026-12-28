/* @jest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockDreams: any[] = [];

jest.mock('expo-router', () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: (...args: unknown[]) => mockBack(...args),
    replace: jest.fn(),
    canGoBack: () => true,
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('react-native', () => ({
  ...jest.requireActual('@/tests/react-native-stub'),
}));
// The stars' module reaches the sky's backdrop image, a native view under Jest.
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-icon={name} />,
}));
jest.mock('@/shared/ui/motion', () => ({
  PressableScale: ({ children, onPress, testID, accessibilityLabel }: any) => (
    <button type="button" data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>{children}</button>
  ),
}));
jest.mock('@/apps/dreamer/core/ui/NoctaliaScreenHeader', () => ({
  NoctaliaScreenHeader: ({ titleKey, actions }: any) => (
    <div>
      <h1>{titleKey}</h1>
      {actions?.map((action: any) => (
        <button key={action.testID} type="button" data-testid={action.testID} aria-label={action.accessibilityLabel}
          onClick={action.onPress} />
      ))}
    </div>
  ),
}));
jest.mock('@/shared/design/ThemeContext', () => {
  const { LightTheme } = require('@/shared/design/journalTheme');
  return { useTheme: () => ({ colors: LightTheme, mode: 'light', shadows: { lg: {} } }) };
});
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => ({ dreams: mockDreams, loaded: true }),
}));
jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({
    formatDate: (value: number) => `on ${new Date(value).getDate()}`,
    formatNumber: String,
    locale: 'en',
  }),
}));
jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    currentLang: 'en',
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key}|${Object.values(params).join(',')}` : key,
  }),
}));
jest.mock('@/apps/dreamer/features/journal/symbols/SymbolMedallion', () => ({ SymbolMedallion: () => null }));

const { AtlasScreen, columnsFor } = require('@/apps/dreamer/features/atlas/AtlasScreen');

const DAY = 24 * 60 * 60 * 1000;
const START = new Date(2026, 8, 2, 7).getTime();
const analyzed = (day: number, keys: readonly string[], dreamType = 'Symbolic Dream') => ({
  id: START + day * DAY,
  transcript: 'x',
  title: `Dream ${day}`,
  interpretation: 'A reading',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType,
  isAnalyzed: true,
  analysisStatus: 'done',
  analyzedAt: START + day * DAY + 1,
  symbols: keys.map((key) => ({ name: key, meaning: '', key: `zz-${key}` })),
});

describe('AtlasScreen', () => {
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
    mockDreams = [];
  });

  // Each returning symbol is a card that says its name, its stars, its discovery date and its seals,
  // and the screen reader hears all of it as one button.
  it('shows one card per constellation, newest discovery first, with a full spoken label', () => {
    mockDreams = [
      analyzed(0, ['river', 'tower']),
      analyzed(1, ['river']),
      analyzed(3, ['tower'], 'Lucid Dream'),
      analyzed(4, ['bird']),
    ];
    render(<AtlasScreen />);

    expect(screen.getByTestId('atlas.count').textContent).toBe('atlas.count|2');
    const cards = screen.getAllByTestId(/^atlas\.card\./);
    expect(cards.map((card) => card.getAttribute('data-testid'))).toEqual(['atlas.card.p:zz-tower', 'atlas.card.p:zz-river']);
    expect(cards[0].getAttribute('aria-label')).toBe(
      `tower, atlas.stars|2, atlas.discovered|on ${new Date(START + 3 * DAY).getDate()}, atlas.seal.lucid`,
    );
    expect(screen.queryByText('atlas.empty.body')).toBeNull();
  });

  // Tapping a constellation opens its own page, where its story and its dreams are; no sheet opens.
  it('opens the constellation page from a card and from a forming entry', () => {
    mockDreams = [analyzed(0, ['river']), analyzed(1, ['river', 'bird'])];
    render(<AtlasScreen />);

    fireEvent.click(screen.getByTestId('atlas.card.p:zz-river'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/constellation/[key]', params: { key: 'p.zz-river' } });

    expect(screen.getByTestId('atlas.forming.count').textContent).toBe('atlas.forming.body_one|1');
    fireEvent.click(screen.getByTestId('atlas.forming.p:zz-bird'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/constellation/[key]', params: { key: 'p.zz-bird' } });
    expect(screen.queryByTestId('sheet.dreamSymbol')).toBeNull();
  });

  // Before any symbol returns, the atlas explains how a constellation is born and offers to note a dream.
  it('explains the empty atlas and opens the recording', () => {
    render(<AtlasScreen />);

    expect(screen.getByText('atlas.empty.body')).toBeTruthy();
    expect(screen.queryByTestId('atlas.count')).toBeNull();
    expect(screen.queryAllByTestId(/^atlas\.card\./)).toHaveLength(0);
    fireEvent.click(screen.getByTestId('atlas.empty.capture'));
    expect(mockPush).toHaveBeenCalledWith('/recording');
  });

  it('leads with the first reading and its date before any symbol returns', () => {
    mockDreams = [analyzed(0, ['river', 'bird'])];
    render(<AtlasScreen />);
    expect(screen.queryByTestId('atlas.empty')).toBeNull();
    expect(screen.getByTestId('atlas.forming.p:zz-river').getAttribute('aria-label')).toContain('on 2 · Dream 0');
    fireEvent.click(screen.getByTestId('atlas.first.dream'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/journal/[id]', params: { id: String(START) } });
    fireEvent.click(screen.getByTestId('atlas.first.capture'));
    expect(mockPush).toHaveBeenCalledWith('/recording');
  });

  it('reads two cards a row on a phone, three from a tablet’s width, and fewer in large text', () => {
    expect([340, 402, 599, 600, 834, 1376].map((width) => columnsFor(width, 1))).toEqual([1, 2, 2, 3, 3, 3]);
    expect([402, 834].map((width) => columnsFor(width, 1.5))).toEqual([1, 1]);
  });

  // The back affordance returns to Tendances.
  it('goes back from the header', () => {
    render(<AtlasScreen />);
    fireEvent.click(screen.getByTestId('atlas.back'));
    expect(mockBack).toHaveBeenCalled();
  });
});
