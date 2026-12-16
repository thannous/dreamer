/* @jest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
const mockNavigate = jest.fn();
const mockUpdateDream = jest.fn((_dream: unknown) => Promise.resolve());
let mockCanGoBack = true;
let mockParams: { key?: string | string[]; star?: string } = {};
let mockDreams: any[] = [];
let mockLoaded = true;

jest.mock('expo-router', () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: (...args: unknown[]) => mockBack(...args),
    replace: (...args: unknown[]) => mockReplace(...args),
    dismissTo: (...args: unknown[]) => mockDismissTo(...args),
    navigate: (...args: unknown[]) => mockNavigate(...args),
    canGoBack: () => mockCanGoBack,
  },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('react-native', () => {
  const React = require('react');
  return {
    ...jest.requireActual('@/tests/react-native-stub'),
    View: ({ children, testID }: any) => React.createElement('div', { 'data-testid': testID }, children),
    Text: ({ children, testID, accessibilityRole }: any) =>
      React.createElement('span', { 'data-testid': testID, role: accessibilityRole === 'header' ? 'heading' : undefined }, children),
  };
});
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('@/tests/react-native-reanimated-stub'),
  useReducedMotion: () => true,
}));
// The stars' module reaches the sky's backdrop image, a native view under Jest.
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/shared/ui/motion', () => ({
  PressableScale: ({ children, onPress, testID, accessibilityLabel }: any) => (
    <button type="button" data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>{children}</button>
  ),
}));
jest.mock('@/shared/ui/motion/motion', () => ({ EASE: { out: 'ease-out', inOut: 'ease-in-out' } }));
jest.mock('@/shared/ui/StandardBottomSheet', () => ({ StandardBottomSheet: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalBook', () => ({
  BookStar: () => null,
  BookSubheading: ({ children }: { children?: React.ReactNode }) => <h2>{children}</h2>,
}));
jest.mock('@/apps/dreamer/features/symbols/useSymbolContent', () => ({ useSymbolContent: () => undefined }));
jest.mock('@/apps/dreamer/core/ui/NoctaliaScreenHeader', () => ({
  NoctaliaScreenHeader: ({ titleKey, actions }: any) => (
    <div>
      <span>{titleKey}</span>
      {actions?.map((action: any) => (
        <button key={action.testID} type="button" data-testid={action.testID} aria-label={action.accessibilityLabel}
          onClick={action.onPress} />
      ))}
    </div>
  ),
}));
jest.mock('@/shared/design/ThemeContext', () => {
  const { DarkTheme } = require('@/shared/design/journalTheme');
  return { useTheme: () => ({ colors: DarkTheme, mode: 'dark', shadows: { lg: {} } }) };
});
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => ({ dreams: mockDreams, loaded: mockLoaded }),
  useDreamsActions: () => ({ updateDream: mockUpdateDream }),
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

const { ConstellationScreen } = require('@/apps/dreamer/features/atlas/ConstellationScreen');

const DAY = 24 * 60 * 60 * 1000;
const START = new Date(2026, 8, 2, 7).getTime();
type Insight = { name: string; meaning: string; key?: string; symbolId?: string };
const analyzed = (day: number, symbols: readonly Insight[], dreamType = 'Symbolic Dream') => ({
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
  symbols,
});
const water: Insight = { name: 'Water', meaning: 'Deep.', symbolId: 'water' };
const lamp: Insight = { name: 'Lamp', meaning: 'Mine.', key: 'grandmother-lamp' };
const bird: Insight = { name: 'Bird', meaning: 'Once.', key: 'blue-bird' };

const journal = () => [
  analyzed(0, [water, lamp]),
  analyzed(1, [water, lamp, bird], 'Lucid Dream'),
];

describe('ConstellationScreen', () => {
  beforeEach(() => {
    mockDreams = journal();
    mockLoaded = true;
    mockCanGoBack = true;
  });
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  // A dictionary symbol's page: its figure, name as the heading, stars, discovery, seals, its
  // story with both dreams, and the way to its dictionary entry.
  it('shows a dictionary constellation with its facts, its story and its dictionary link', () => {
    mockParams = { key: 'd.water' };
    render(<ConstellationScreen />);

    expect(screen.getByTestId('atlas.figure')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Water' })).toBeTruthy();
    expect(screen.getByTestId('constellation.stars').textContent).toBe('atlas.stars|2');
    expect(screen.getByTestId('constellation.discovered').textContent).toBe(`atlas.discovered|on ${new Date(START + DAY).getDate()}`);
    expect(screen.getByTestId('atlas.seal.lucid')).toBeTruthy();
    // The story is the sheet's own: its status line and the dreams it went through.
    expect(screen.getByTestId('text.dreamSymbol.status')).toBeTruthy();
    expect(screen.getAllByTestId(/^dreamSymbol\.appearance\./)).toHaveLength(2);

    fireEvent.click(screen.getByTestId('constellation.dictionary'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/symbol-detail/[id]', params: { id: 'water' } });

    fireEvent.click(screen.getByTestId(`dreamSymbol.appearance.${START}`));
    expect(mockPush).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: '/journal/[id]' }));
  });

  it('turns the pages of the constellation, checks quotes against edits and opens the selected dream', () => {
    mockParams = { key: 'd.water' };
    mockDreams[0] = { ...mockDreams[0], remoteId: 42, transcript: 'The river at dawn.',
      symbols: [{ ...water, sourceExcerpt: 'river' }] };
    const { rerender } = render(<ConstellationScreen />);
    const preview = () => screen.getByTestId('atlas.dreams.open');
    expect(preview().textContent).toContain('Dream 1');
    fireEvent.click(screen.getByTestId('atlas.dreams.previous'));
    expect(screen.getByTestId('atlas.dreams.excerpt').textContent).toBe('river');
    fireEvent.click(preview());
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: { id: String(START), remoteId: '42' } });
    mockDreams = [{ ...mockDreams[0], transcript: 'The sea.' }, mockDreams[1], analyzed(2, [water])];
    rerender(<ConstellationScreen />);
    expect(screen.getByTestId('atlas.dreams.excerpt').textContent).toBe('The sea.');
    mockDreams = mockDreams.slice(1);
    rerender(<ConstellationScreen />);
    expect(preview().textContent).toContain('Dream 2');
  });

  it('starts on the selected dream of the sky even when another dream has the same date', () => {
    mockParams = { key: 'd.water', star: 'remote:12' };
    mockDreams = [12, 13].map(remoteId => ({ ...analyzed(0, [water]), remoteId, title: `Wave ${remoteId}` }));
    render(<ConstellationScreen />);
    expect(screen.getByTestId('atlas.dreams.open').textContent).toContain('Wave 12');
    fireEvent.click(screen.getByTestId('atlas.dreams.next'));
    expect(screen.getByTestId('atlas.dreams.open').textContent).toContain('Wave 13');
  });

  // The dreamer's own symbol has a page too, made theirs on opening; a companion opens its own page.
  it('shows a personal constellation, confirms it, and opens a companion’s page', async () => {
    mockParams = { key: 'p.grandmother-lamp' };
    render(<ConstellationScreen />);

    expect(screen.getByRole('heading', { name: 'Lamp' })).toBeTruthy();
    expect(screen.queryByTestId('constellation.dictionary')).toBeNull();
    expect(screen.getByText('journal.symbols.personal.body')).toBeTruthy();
    await waitFor(() => expect(mockUpdateDream).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId('dreamSymbol.companion.d.water'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/constellation/[key]', params: { key: 'd.water' } });
  });

  // A symbol seen once is a lone star, not yet a constellation: no stars count, no discovery.
  it('tells a symbol taking shape as a lone star', () => {
    mockParams = { key: 'p.blue-bird' };
    render(<ConstellationScreen />);

    expect(screen.getByRole('heading', { name: 'Bird' })).toBeTruthy();
    expect(screen.getByTestId('constellation.forming').textContent).toBe('atlas.forming.entry');
    expect(screen.queryByTestId('constellation.stars')).toBeNull();
  });

  // A stale link waits for the journal, then says the constellation is gone and leads to the atlas.
  it('waits for the journal, then tells an unknown constellation honestly', () => {
    mockParams = { key: 'p.vanished' };
    mockLoaded = false;
    const { rerender } = render(<ConstellationScreen />);
    expect(screen.getByTestId('constellation.loading').textContent).toBe('atlas.loading');
    expect(screen.queryByTestId('constellation.missing')).toBeNull();

    mockLoaded = true;
    rerender(<ConstellationScreen />);
    expect(screen.getByText('atlas.constellation.missing')).toBeTruthy();
    fireEvent.click(screen.getByTestId('constellation.missing.atlas'));
    expect(mockDismissTo).toHaveBeenCalledWith('/constellations');
    expect(mockUpdateDream).not.toHaveBeenCalled();
  });

  it('treats a segment that names no symbol as unknown', () => {
    mockParams = { key: 'water' };
    render(<ConstellationScreen />);
    expect(screen.getByTestId('constellation.missing')).toBeTruthy();
  });

  // Back returns to the atlas: through history, or by replacing a page opened from a link.
  it('goes back, or to the atlas when there is no history', () => {
    mockParams = { key: 'd.water' };
    render(<ConstellationScreen />);
    fireEvent.click(screen.getByTestId('constellation.back'));
    expect(mockBack).toHaveBeenCalled();

    mockCanGoBack = false;
    fireEvent.click(screen.getByTestId('constellation.back'));
    expect(mockReplace).toHaveBeenCalledWith('/constellations');
  });
});
