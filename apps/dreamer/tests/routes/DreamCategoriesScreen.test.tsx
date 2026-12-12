/* @jest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { TID } from '@/shared/platform/testIDs';

afterEach(() => {
  cleanup();
  jest.clearAllMocks();
});

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockUseLocalSearchParams = jest.fn();

let mockWindowWidth = 390;
let mockArtworkProps: { style?: { marginHorizontal?: number } } = {};

jest.mock('expo-router', () => ({
  router: { push: mockPush, back: mockBack },
  useLocalSearchParams: mockUseLocalSearchParams,
}));

jest.mock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, any>) => {
    const {
      testID,
      onPress,
      accessibilityRole,
      accessibilityLabel,
      hitSlop,
      contentContainerStyle,
      onScrollBeginDrag,
      onScrollEndDrag,
      onMomentumScrollBegin,
      onMomentumScrollEnd,
      numberOfLines,
      style,
      ...rest
    } = props;
    const flatten = (value: any): Record<string, any> => (Array.isArray(value)
      ? Object.assign({}, ...value.filter(Boolean).map(flatten))
      : value ?? {});
    return {
      ...rest,
      ...(testID ? { 'data-testid': testID } : {}),
      ...(contentContainerStyle ? { 'data-content-container-style': JSON.stringify(flatten(contentContainerStyle)) } : {}),
      ...(onPress ? { onClick: onPress } : {}),
      ...(accessibilityRole ? { role: accessibilityRole } : {}),
      ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
    };
  };
  const createElement = (tag: string) => {
    const MockNativeElement = ({
      children,
      ...props
    }: {
      children?: React.ReactNode;
      [key: string]: any;
    }) => React.createElement(tag, toDomProps(props), children);
    MockNativeElement.displayName = `MockNative${tag}`;
    return MockNativeElement;
  };

  return {
    __esModule: true,
    Pressable: createElement('button'),
    ScrollView: createElement('div'),
    Text: createElement('span'),
    View: createElement('div'),
    useWindowDimensions: () => ({ width: mockWindowWidth, height: 844, scale: 1, fontScale: 1 }),
    Platform: {
      OS: 'web',
      select: (values: Record<string, any>) => values?.web ?? values?.default,
    },
    StyleSheet: {
      create: <T extends Record<string, any>>(styles: T) => styles,
      flatten: (style: any) => (Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean)) : style),
      hairlineWidth: 1,
    },
  };
});

// This route fixture exercises navigation; actual media is qualified in web E2E.
jest.mock('expo-image', () => ({ Image: () => null }));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/apps/dreamer/core/hooks/useClearWebFocus', () => ({
  useClearWebFocus: () => {},
}));

jest.mock('@/apps/dreamer/features/analysis/AnalysisReadingModal', () => ({
  AnalysisReadingModal: () => null,
}));

jest.mock('@/apps/dreamer/features/journal/media/useDreamMedia', () => ({
  useDreamMedia: () => ({ imageUrl: undefined, imageCacheKey: undefined, error: false, retry: jest.fn() }),
}));

jest.mock('@/apps/dreamer/features/quota/useQuota', () => ({
  useQuota: () => ({ tier: 'plus', subscriptionLoading: false }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'dark',
    colors: {
      accent: '#6f62b5',
      accentText: '#b6a8ff',
      backgroundCard: '#221b3b',
      backgroundSecondary: '#2f274f',
      backgroundDark: '#0b0a12',
      divider: '#3a3357',
      textPrimary: '#fff',
      textSecondary: '#c7c2d7',
      textOnAccentSurface: '#fff',
      tags: {
        mystical: '#9b8cff',
        calm: '#6ee7d8',
      },
    },
    shadows: { xl: {}, lg: {}, md: {}, sm: {} },
  }),
}));

const mockUseDreams = jest.fn();
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => mockUseDreams(),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));

jest.mock('@/apps/dreamer/core/ui/GlassCard', () => ({
  FlatGlassCard: function MockFlatGlassCard({
    children,
    testID,
  }: {
    children?: React.ReactNode;
    testID?: string;
  }) {
    return <div data-testid={testID}>{children}</div>;
  },
  GlassCard: function MockGlassCard({
    children,
    onPress,
    testID,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) {
    return (
      <button data-testid={testID} onClick={onPress}>
        {children}
      </button>
    );
  },
}));

jest.mock('@/apps/dreamer/core/ui/PageHeader', () => ({
  PageHeaderContent: () => <div data-testid="page-header" />,
}));

jest.mock('@/shared/design/theme', () => ({
  Fonts: {
    fraunces: {
      medium: 'Fraunces-Medium',
      semiBold: 'Fraunces-SemiBold',
    },
    outfit: {
      regular: 'Outfit-Regular',
      medium: 'Outfit-Medium',
    },
    lora: {
      bold: 'Lora-Bold',
    },
  },
}));

jest.mock('@/apps/dreamer/core/ui/moti', () => ({
  MotiView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  MotiText: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));

jest.mock('@/shared/ui/DreamerBackground', () => ({
  DreamerArtworkWindow: (props: { style?: { marginHorizontal?: number } }) => {
    mockArtworkProps = props;
    return null;
  },
}));

const { default: DreamCategoriesScreen } = require('@/app/dream-categories/[id]');

describe('Dream categories screen', () => {
  it('[B] Given a dream When pressing a category Then it navigates to the chat route', () => {
    mockUseLocalSearchParams.mockReturnValue({ id: '123' });
    mockUseDreams.mockReturnValue({
      dreams: [{ id: 123, title: 'A dream', chatHistory: [] }],
    });

    render(<DreamCategoriesScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.DreamCategory('symbols')));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/dream-chat/[id]',
      params: { id: '123', category: 'symbols' },
    });
  });

  it('offers the recap alongside the first saved exchange, before the next questions', () => {
    mockUseLocalSearchParams.mockReturnValue({ id: '123' });
    const dream = { id: 123, title: 'L’éléphant au sommet de la grande roue' };
    mockUseDreams.mockReturnValue({ dreams: [{ ...dream, chatHistory: [] }] });
    const view = render(<DreamCategoriesScreen />);
    expect(screen.queryByTestId(TID.Button.Exploration360Synthesis)).toBeNull();

    mockUseDreams.mockReturnValue({ dreams: [{ ...dream, chatHistory: [
      { id: 'u1', role: 'user', text: 'Quelle image ?', meta: { category: 'symbols' } },
      { id: 'm1', role: 'model', text: 'La grande roue.' },
    ] }] });
    view.rerender(<DreamCategoriesScreen />);
    const saved = screen.getByTestId('text.reflection.exchangeSaved');
    const recap = screen.getByTestId(TID.Button.Exploration360Synthesis);
    const questions = screen.getByText('dream_categories.explore_angle');
    expect(saved.compareDocumentPosition(recap) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(recap.compareDocumentPosition(questions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const axis of ['symbols', 'emotions', 'growth'] as const) {
      expect(screen.getByTestId(TID.Button.DreamCategory(axis))).toBeTruthy();
    }
  });

  it('[B] Given a fully explored dream When pressing synthesis Then it opens the synthesis chat route', () => {
    mockUseLocalSearchParams.mockReturnValue({ id: '123' });
    mockUseDreams.mockReturnValue({
      dreams: [
        {
          id: 123,
          title: 'A dream',
          chatHistory: [
            { id: 'u1', role: 'user', text: 'symbols', meta: { category: 'symbols' } },
            { id: 'm1', role: 'model', text: 'Symbol reply' },
            { id: 'u2', role: 'user', text: 'emotions', meta: { category: 'emotions' } },
            { id: 'm2', role: 'model', text: 'Emotion reply' },
            { id: 'u3', role: 'user', text: 'growth', meta: { category: 'growth' } },
            { id: 'm3', role: 'model', text: 'Growth reply' },
          ],
        },
      ],
    });

    render(<DreamCategoriesScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.Exploration360Synthesis));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/dream-chat/[id]',
      params: { id: '123', mode: 'synthesis' },
    });
  });

  it.each([390, 951])('keeps the painting edge to edge where the reading column is capped, as on an open Duo (%i dp)', (windowWidth: number) => {
    mockUseLocalSearchParams.mockReturnValue({ id: '123' });
    mockUseDreams.mockReturnValue({ dreams: [{ id: 123, title: 'A dream', chatHistory: [] }] });
    mockWindowWidth = windowWidth;
    try {
      render(<DreamCategoriesScreen />);
      // The reading column is centred and capped; its text starts after the column's own padding.
      const column = JSON.parse(screen.getByTestId('screen.dreamCategories')
        .querySelector('[data-content-container-style]')
        ?.getAttribute('data-content-container-style') ?? '{}') as { maxWidth: number; paddingHorizontal: number };
      const columnWidth = Math.min(windowWidth, column.maxWidth);
      const textStart = (windowWidth - columnWidth) / 2 + column.paddingHorizontal;
      // Pulled back by that much on each side, the painting meets both edges of the window.
      expect(mockArtworkProps.style?.marginHorizontal).toBe(-textStart);
    } finally {
      mockWindowWidth = 390;
    }
  });

  it('[E] Given an unknown dream id When rendering Then it shows a not-found message', () => {
    mockUseLocalSearchParams.mockReturnValue({ id: '999' });
    mockUseDreams.mockReturnValue({ dreams: [] });

    render(<DreamCategoriesScreen />);

    expect(screen.getByText('dream_categories.not_found.title')).toBeTruthy();
  });
});


it('keeps the selected remote identity when opening a category with identical dates', () => {
  mockUseLocalSearchParams.mockReturnValue({ id: '123', remoteId: '2501' });
  mockUseDreams.mockReturnValue({ dreams: [
    { id: 123, remoteId: 17, title: 'Other', chatHistory: [] },
    { id: 123, remoteId: 2501, clientRequestId: 'last-request', title: 'Selected', chatHistory: [] },
  ] });
  render(<DreamCategoriesScreen />);
  fireEvent.click(screen.getByTestId(TID.Button.DreamCategory('symbols')));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/dream-chat/[id]', params: {
    id: '123', remoteId: '2501', clientRequestId: 'last-request', category: 'symbols',
  } });
});
