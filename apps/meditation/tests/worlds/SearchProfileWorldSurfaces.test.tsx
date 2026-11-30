/* eslint-disable @typescript-eslint/no-require-imports -- Jest hoists module factories above imports. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native-legacy';
import React from 'react';

import ProfileTab from '@/app/(drawer)/(tabs)/profile';
import SearchTab from '@/app/(drawer)/(tabs)/search';
import CategoryScreen from '@/app/category/[slug]';
import HistoryScreen from '@/app/history';

import { WORLD_BY_ID, type WorldId } from '@/constants/worlds';
import { WorldProvider } from '@/context/WorldContext';
import { TID } from '@/lib/testIDs';
import type { PracticeEntry } from '@/lib/types';
import { StorageKey } from '@/services/storageService';

const mockPush = jest.fn();
let mockLibraryState: { favorites: string[]; practiceLog: PracticeEntry[] } = {
  favorites: [],
  practiceLog: [],
};
let mockIsPlus = false;

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ slug: 'sleep' }),
}));

jest.mock('@/hooks/useCompactLayout', () => ({
  useCompactLayout: () => false,
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

jest.mock('@/hooks/useTabBarInset', () => ({
  useTabBarInset: () => 96,
  DrawerButtonClearance: 56,
  accessibleTabBarHeight: (baseHeight: number, fontScale: number) =>
    Math.ceil(baseHeight + Math.max(0, fontScale - 1) * 44),
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  const SafeAreaView = ({ children, ...props }: React.PropsWithChildren<object>) =>
    React.createElement(View, props, children);
  return {
    SafeAreaView,
    SafeAreaProvider: ({ children }: React.PropsWithChildren) =>
      React.createElement(View, null, children),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 24, left: 0 }),
  };
});

jest.mock('@/context/LibraryContext', () => ({
  useLibrary: () => ({ ...mockLibraryState, progress: {} }),
  useLibraryMetadata: () => mockLibraryState,
}));

jest.mock('@/context/SubscriptionContext', () => ({
  useSubscription: () => ({ isPlus: mockIsPlus }),
}));

jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren<{ theme: string }>) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));

const renderInWorld = async (
  screenName: 'search' | 'profile' | 'category' | 'history',
  worldId: WorldId
) => {
  await AsyncStorage.setItem(StorageKey.world, JSON.stringify(worldId));
  const view = render(
    screenName === 'search' ? (
      <SearchTab />
    ) : screenName === 'profile' ? (
      <ProfileTab />
    ) : screenName === 'history' ? (
      <HistoryScreen />
    ) : (
      <CategoryScreen />
    ),
    { wrapper: WorldProvider }
  );

  await waitFor(() =>
    expect(
      view.root.findByProps({ testID: `world-scene-motion.${WORLD_BY_ID[worldId].motion}` })
    ).toBeTruthy()
  );

  return view;
};

describe('Search and Profile world surfaces', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockPush.mockClear();
    mockLibraryState = { favorites: [], practiceLog: [] };
    mockIsPlus = false;
  });

  it('lets Search category titles wrap instead of truncating them', async () => {
    await renderInWorld('search', 'constellation');

    expect(screen.getByTestId('search.category-title.dream-prep').props.numberOfLines).toBeUndefined();
  });

  it('keeps Search content above the tab bar and its title clear of the drawer button', async () => {
    await renderInWorld('search', 'constellation');

    expect(screen.getByTestId(TID.Screen.Search).props.contentContainerStyle).toEqual(
      expect.objectContaining({ paddingBottom: 96 })
    );
    expect(screen.getByTestId('search.title-row').props.style).toEqual(
      expect.objectContaining({ paddingRight: 56 })
    );
  });

  it('reads a Search category hint to assistive technology', async () => {
    await renderInWorld('search', 'constellation');

    expect(screen.getByTestId(TID.Option.CategoryDreamPrep).props.accessibilityHint).toBe(
      'Ask the night a question'
    );
  });

  // Was « … by all three benefits » printed on every card. A list row now
  // shows title, length and method only: the three benefits made each card six
  // lines tall. They stay in the accessible name and on the session page.
  it('marks a free Search card as Free, not Plus, with the benefits in the accessible name', async () => {
    await renderInWorld('search', 'constellation');

    const prefix = TID.Option.SearchSleepDescent;
    expect(screen.getByTestId(`${prefix}.title`).props.numberOfLines).toBeUndefined();
    expect(screen.getByTestId(`${prefix}.method`)).toBeTruthy();
    expect(screen.queryByTestId(`${prefix}.benefit.1`)).toBeNull();
    expect(screen.queryByText('A long, slow exhale')).toBeNull();
    expect(screen.getByTestId(`${prefix}.access`)).toHaveTextContent('Free');
    expect(screen.getByTestId(`${prefix}.access`)).not.toHaveTextContent('Plus');
    expect(screen.getByTestId(prefix).props.accessibilityLabel).toEqual(
      expect.stringContaining('A long, slow exhale. Prepares for sleep. Done lying down. Free')
    );
  });

  it('marks a saved Plus category row as Plus and saved, with three benefits read out', async () => {
    mockLibraryState = { favorites: ['sleep-body-scan'], practiceLog: [] };

    await renderInWorld('category', 'constellation');

    expect(screen.getByTestId('category.session.sleep-body-scan.access')).toHaveTextContent('Plus');
    expect(screen.getByTestId('category.session.sleep-body-scan.access')).not.toHaveTextContent('Free');
    expect(screen.getByTestId('category.session.sleep-body-scan.saved')).toHaveTextContent(
      'Saved, but Plus is still required'
    );
    expect(screen.queryByTestId('category.session.sleep-body-scan.benefit.1')).toBeNull();
    expect(screen.getByTestId('category.session.sleep-body-scan').props.accessibilityLabel).toEqual(
      expect.stringContaining('Releases tension. Anchors attention. A long practice. Plus')
    );
  });

  it('offers a recent session before streak metrics and keeps saved Plus sessions as bookmarks', async () => {
    mockLibraryState = {
      favorites: ['sleep-body-scan'],
      practiceLog: [
        {
          dateISO: '2026-08-24',
          sessionId: 'sleep-descent',
          seconds: 600,
        },
      ],
    };

    await renderInWorld('profile', 'dawn');

    expect(screen.getByTestId('profile.return-glass')).toBeTruthy();
    expect(screen.getByTestId('profile.return.subtitle')).toHaveTextContent(
      'Return to Bringing the breath down · 10 min'
    );
    expect(screen.getByTestId('profile.return.cta')).toHaveTextContent('Open this session');
    expect(screen.getByText('This week')).toBeTruthy();
    expect(screen.getByTestId('profile.calendar-glass')).toBeTruthy();
    expect(screen.queryByText('Best run')).toBeNull();
    expect(screen.queryByText('Not yet today')).toBeNull();
    expect(screen.getByTestId('profile.favorites.locked')).toHaveTextContent(
      'Saved sessions stay bookmarks. Plus is still required to play the locked ones.'
    );

    fireEvent.press(screen.getByTestId('profile.return.cta'));
    expect(mockPush).toHaveBeenCalledWith('/session/sleep-descent');
  });

  it('marks an unlocked Plus session as owned rather than locked', async () => {
    mockIsPlus = true;
    mockLibraryState = { favorites: ['sleep-body-scan'], practiceLog: [] };

    await renderInWorld('category', 'constellation');

    expect(screen.getByTestId('category.session.sleep-body-scan.access')).toHaveTextContent(
      'Noctalia Plus is active'
    );
    expect(screen.getByTestId('category.session.sleep-body-scan.saved')).toHaveTextContent('Saved');
    expect(screen.getByTestId('category.session.sleep-body-scan.saved')).not.toHaveTextContent(
      'Saved, but Plus is still required'
    );
    expect(screen.getByTestId('category.session.sleep-body-scan').props.accessibilityLabel).toEqual(
      expect.stringContaining('Noctalia Plus is active')
    );
  });

  it('announces the full history count even when rows can be virtualized', async () => {
    const entry = { dateISO: '2026-08-24', sessionId: 'sleep-descent', seconds: 600 };
    mockLibraryState.practiceLog = [entry];
    const view = await renderInWorld('history', 'dawn');
    expect(screen.getByLabelText(/^Practised once\./)).toBeTruthy();

    mockLibraryState.practiceLog = [entry, entry];
    view.rerender(<HistoryScreen />);
    expect(screen.getByLabelText(/^Practised 2 times\./)).toBeTruthy();
    expect(screen.queryByLabelText(/^Practised once\./)).toBeNull();
  });

});
