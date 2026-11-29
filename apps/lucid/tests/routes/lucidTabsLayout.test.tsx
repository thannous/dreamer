/* @jest-environment jsdom */

import React from 'react';
import { cleanup, render } from '@testing-library/react';

const mockScreenOptions = new Map<string, unknown>();
let mockNavigatorOptions: unknown;
let mockDimensions = { width: 390, height: 844, scale: 1, fontScale: 1 };

afterEach(() => {
  cleanup();
  mockScreenOptions.clear();
  mockNavigatorOptions = undefined;
  mockDimensions = { width: 390, height: 844, scale: 1, fontScale: 1 };
});

jest.mock('expo-router', () => {
  const Tabs = ({
    children,
    screenOptions,
  }: {
    children?: React.ReactNode;
    screenOptions?: unknown;
  }) => {
    mockNavigatorOptions = screenOptions;
    return <nav>{children}</nav>;
  };
  const TabsScreen = ({ name, options }: { name: string; options: unknown }) => {
    mockScreenOptions.set(name, options);
    return <div data-testid={`screen-${name}`} />;
  };
  TabsScreen.displayName = 'MockLucidTabsScreen';
  Tabs.Screen = TabsScreen;
  return { Tabs };
});

jest.mock('@expo/vector-icons/Ionicons', () => ({ __esModule: true, default: () => <span />,
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  StyleSheet: { create: <T,>(styles: T) => styles },
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => mockDimensions,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('@/components/haptic-tab', () => ({
  HapticTab: ({ children }: { children?: React.ReactNode }) => <button>{children}</button>,
}));

jest.mock('@/apps/lucid/core/theme', () => ({
  // Les échelles sont des constantes pures : aucune raison de les simuler, et
  // les simuler faisait planter les StyleSheet.create qui les lisent au chargement.
  ...jest.requireActual('@/apps/lucid/core/theme'),
  getLucidPalette: () => ({
    accentStrong: '#4f2fa8',
    background: '#f6f3ff',
    border: '#d8cff3',
    overlay: '#fff',
    text: '#201a35',
    textMuted: '#736d82',
  }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'light' }),
}));

jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => ({
  useLucidTrainer: () => ({
    content: {
      chrome: {
        tabs: {
          today: 'Today',
          journal: 'Journal',
          programs: 'Journeys',
          night: 'Night',
          progress: 'Insights',
          settings: 'Profile',
        },
      },
    },
  }),
}));

const { default: LucidTabsLayout } = require('@/apps/lucid/app/lucid/(tabs)/_layout');

describe('Lucid tabs layout', () => {
  it('keeps navigator and per-screen options stable across parent rerenders', () => {
    const view = render(<LucidTabsLayout />);
    const firstNavigatorOptions = mockNavigatorOptions;
    const firstScreenOptions = new Map(mockScreenOptions);

    view.rerender(<LucidTabsLayout />);

    expect(mockNavigatorOptions).toBe(firstNavigatorOptions);
    expect([...mockScreenOptions.keys()]).toEqual([
      'index',
      'journal',
      'programs',
      'night',
      'progress',
      'settings',
    ]);
    for (const [name, options] of firstScreenOptions) {
      expect(mockScreenOptions.get(name)).toBe(options);
    }
  });

  // Expo Router 58 redirects a focused `href: null` tab to Today, which made
  // Night and Settings unreachable. They stay plain routes with no tab button.
  it('keeps Night and Settings reachable but out of the tab bar', () => {
    render(<LucidTabsLayout />);

    for (const [name, title] of [
      ['night', 'Night'],
      ['settings', 'Profile'],
    ] as const) {
      const options = mockScreenOptions.get(name) as {
        href?: unknown;
        title: string;
        tabBarButton: () => unknown;
        tabBarItemStyle: unknown;
      };
      expect(options).not.toHaveProperty('href');
      expect(options.title).toBe(title);
      expect(options.tabBarButton()).toBeNull();
      // The bar renders a flex item per route; a hidden one must not take a slot.
      expect(options.tabBarItemStyle).toEqual({ display: 'none' });
    }
  });
});
