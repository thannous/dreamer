/* @jest-environment jsdom */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, jest } from '@jest/globals';

import { DreamSymbolSheet } from '@/apps/dreamer/features/journal/symbols/DreamSymbolSheet';
import { buildSymbolIndex } from '@/apps/dreamer/features/symbols/links';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

// Isolation control: in the web journey the dreamer's own symbol is always opened from its
// first reading before Tendances lists it, so a symbol never opened is not reached there;
// its mock analysis never names two dictionary neighbours, and no reading predates keys.

const mockUpdateDream = jest.fn((_dream: DreamAnalysis) => Promise.resolve());

jest.mock('react-native', () => {
  const React = require('react');
  return {
    Platform: { OS: 'web', select: (options: Record<string, unknown>) => options.web ?? options.default },
    StyleSheet: { create: (styles: Record<string, unknown>) => styles, absoluteFill: {} },
    Text: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
      <span data-testid={testID}>{children}</span>
    ),
    View: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
      <div data-testid={testID}>{children}</div>
    ),
  };
});
jest.mock('react-native-reanimated', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: { View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div> },
    cubicBezier: () => 'ease',
    useReducedMotion: () => true,
  };
});
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/shared/ui/motion', () => ({
  PressableScale: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <button type="button" data-testid={testID}>{children}</button>
  ),
}));
jest.mock('@/shared/ui/motion/motion', () => ({ EASE: { out: 'ease-out' } }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalBook', () => ({
  BookStar: () => null,
  BookSubheading: ({ children }: { children?: React.ReactNode }) => <h2>{children}</h2>,
}));
jest.mock('@/apps/dreamer/features/journal/symbols/SymbolMedallion', () => ({ SymbolMedallion: () => null }));
jest.mock('@/shared/ui/StandardBottomSheet', () => ({
  StandardBottomSheet: ({ visible, headerContent, children }: {
    visible: boolean;
    headerContent?: React.ReactNode;
    children?: React.ReactNode;
  }) => (visible ? <section>{headerContent}{children}</section> : null),
}));
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsActions: () => ({ updateDream: mockUpdateDream }),
}));
jest.mock('@/shared/design/ThemeContext', () => {
  const { DarkTheme } = require('@/shared/design/journalTheme');
  return { useTheme: () => ({ colors: DarkTheme, mode: 'dark' }) };
});
jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ currentLang: 'en', t: (key: string) => key }),
}));
jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({ formatDate: (value: number) => new Date(value).toISOString().slice(0, 10) }),
}));

const night = (day: number): DreamAnalysis => ({
  id: Date.UTC(2026, 9, day, 6),
  transcript: 'x',
  title: `Dream ${day}`,
  interpretation: 'Reading',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType: 'Symbolic Dream',
  isAnalyzed: true,
  analysisStatus: 'done',
  symbols: [{ name: 'Lamp', meaning: 'Mine.', key: 'grandmother-lamp' }],
});

const dreams = [night(10), night(12)];

function openSymbol(journal: DreamAnalysis[], linkKey: string, dream: DreamAnalysis | null) {
  render(
    <DreamSymbolSheet index={buildSymbolIndex(journal, 'en')} dream={dream} linkKey={linkKey}
      onSelect={() => undefined} onClose={() => undefined} />,
  );
}

const openLamp = (dream: DreamAnalysis | null) => openSymbol(dreams, 'p:grandmother-lamp', dream);

describe('DreamSymbolSheet', () => {
  it('tells the birth of the dreamer’s own symbol from the reading it was born in', () => {
    openLamp(dreams[0]);

    expect(screen.getByText('journal.symbols.born.eyebrow')).toBeTruthy();
  });

  it('does not tell a birth from a later reading: the symbol has already come back', () => {
    openLamp(dreams[1]);

    expect(screen.getByText('journal.symbols.kind.personal')).toBeTruthy();
    expect(screen.queryByText('journal.symbols.born.eyebrow')).toBeNull();
  });

  it('makes a symbol theirs through a keyed reading when its first dream named it before keys', async () => {
    mockUpdateDream.mockClear();
    const older = { ...night(8), symbols: [{ name: 'Lamp', meaning: 'Before keys.' }] };
    openSymbol([older, ...dreams], 'p:grandmother-lamp', older);

    expect(screen.getByText('journal.symbols.born.eyebrow')).toBeTruthy();
    await waitFor(() => expect(mockUpdateDream).toHaveBeenCalledTimes(1));
    expect(mockUpdateDream.mock.calls[0][0].id).toBe(dreams[1].id);
  });

  it('quotes the latest two actual accounts and falls back to the title for an edited dream', () => {
    const journal = [night(8), night(10), night(12)].map((dream, i) => ({
      ...dream, transcript: i === 1 ? 'New text' : 'I leave the lamp by the window.',
      symbols: [{ ...dream.symbols![0], sourceExcerpt: 'I leave the lamp' }],
    }));
    openSymbol(journal, 'p:grandmother-lamp', null);
    expect(screen.getByTestId('dreamSymbol.compare.' + journal[2].id).textContent).toContain('I leave the lamp');
    expect(screen.getByTestId('dreamSymbol.compare.' + journal[1].id).textContent).toContain('Dream 10');
    expect(screen.queryByTestId('dreamSymbol.compare.' + journal[0].id)).toBeNull();
  });

  it('shows the dictionary neighbours the dreamer has dreamed, even in other dreams', () => {
    const journal = [
      { ...night(10), symbols: [{ name: 'Water', meaning: 'Deep.', symbolId: 'water' }] },
      { ...night(12), symbols: [{ name: 'Rain', meaning: 'Again.', symbolId: 'rain' }] },
      { ...night(14), symbols: [{ name: 'Door', meaning: 'Shut.', symbolId: 'door' }] },
    ];
    openSymbol(journal, 'd:water', journal[0]);

    expect(screen.getByText('journal.symbols.related.header')).toBeTruthy();
    expect(screen.getByTestId('dreamSymbol.related.d.rain')).toBeTruthy();
    expect(screen.queryByTestId('dreamSymbol.related.d.door')).toBeNull();
  });

  it('opened outside a reading, makes a returning symbol theirs without telling a birth', async () => {
    mockUpdateDream.mockClear();
    openLamp(null);

    expect(screen.getByText('journal.symbols.kind.personal')).toBeTruthy();
    expect(screen.queryByText('journal.symbols.born.eyebrow')).toBeNull();
    expect(screen.queryByText('journal.symbols.born.body')).toBeNull();
    await waitFor(() => expect(mockUpdateDream).toHaveBeenCalledTimes(1));
    const saved = mockUpdateDream.mock.calls[0][0];
    expect(saved.id).toBe(dreams[1].id);
    expect(saved.symbols?.[0].confirmedAt).toEqual(expect.any(Number));
  });
});
