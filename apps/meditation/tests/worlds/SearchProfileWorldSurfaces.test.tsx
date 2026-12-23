/* eslint-disable @typescript-eslint/no-require-imports -- Jest hoists module factories above imports. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native-legacy';
import React from 'react';

import ProfileTab from '@/app/(drawer)/(tabs)/profile';
import SearchTab from '@/app/(drawer)/(tabs)/search';
import CategoryScreen from '@/app/category/[slug]';
import HistoryScreen from '@/app/history';

import { getCategoryArtwork } from '@/constants/catalogArtwork';
import { WORLD_BY_ID, type WorldId } from '@/constants/worlds';
import { WorldProvider } from '@/context/WorldContext';
import { TID } from '@/lib/testIDs';
import type { PracticeEntry, SessionProgress } from '@/lib/types';
import { StorageKey } from '@/services/storageService';

const mockPush = jest.fn();
let mockLibraryState: { favorites: string[]; practiceLog: PracticeEntry[] } = {
  favorites: [],
  practiceLog: [],
};
let mockIsPlus = false;
let mockProgress: Record<string, SessionProgress> = {};
let mockPlaying = false;

jest.mock('@/context/PlayerContext', () => ({
  usePlayerState: () => mockPlaying ? { session: { id: 'sleep-descent' }, status: 'paused' }
    : { session: null, status: 'idle' },
}));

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
  useLibrary: () => ({ ...mockLibraryState, progress: mockProgress }),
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

  // The painting that opens the page tells which world is on, category pages aside.
  const world = WORLD_BY_ID[worldId];
  const painting = screenName === 'category' ? getCategoryArtwork('sleep', world.appearance)
    : screenName === 'profile' ? world.artwork.completion : world.artwork.journey;
  await waitFor(() =>
    expect(view.root.findAllByProps({
      testID: screenName === 'category' ? 'category.hero.image' : 'page.painting.image',
    })[0].props.source).toBe(painting)
  );

  return view;
};

describe('Search and Profile world surfaces', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockPush.mockClear();
    mockLibraryState = { favorites: [], practiceLog: [] };
    mockIsPlus = false;
    mockPlaying = false;
    mockProgress = {};
  });

  it('switches between a typed duration and exact quick picks, then restores categories', async () => {
    await renderInWorld('search', 'constellation');
    const field = screen.getByPlaceholderText('Sleep, 10 min…');
    fireEvent.changeText(field, '10 min');
    expect(screen.getByText('7 sessions')).toBeTruthy();
    expect(screen.getByTestId('btn.search.duration.10').props.accessibilityState.selected).toBe(true);
    fireEvent.press(screen.getByTestId('btn.search.duration.5'));
    expect(screen.getByText('6 sessions')).toBeTruthy();
    expect(screen.queryByTestId(TID.Option.SearchSleepDescent)).toBeNull();
    fireEvent.press(screen.getByTestId('btn.search.duration.5'));
    expect(screen.getByTestId(TID.Option.SearchSleepDescent)).toBeTruthy();
    fireEvent.changeText(field, 'anx');
    expect(screen.queryByTestId(TID.Option.SearchSleepDescent)).toBeNull();
    expect(screen.queryByTestId('search.empty')).toBeNull();
    fireEvent.press(screen.getByTestId('btn.search.clear'));
    expect(screen.getByTestId(TID.Option.SearchSleepDescent)).toBeTruthy();
    expect(screen.queryByTestId('btn.search.clear')).toBeNull();
  });

  it('filters the list in place by category and combines it with a duration', async () => {
    await renderInWorld('search', 'constellation');
    expect(screen.getByTestId('option.category.all').props.accessibilityState).toEqual({ selected: true });

    fireEvent.press(screen.getByTestId('option.category.stress'));
    expect(screen.getByTestId('option.category.stress').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('option.category.all').props.accessibilityState).toEqual({ selected: false });
    expect(screen.queryByTestId(TID.Option.SearchSleepDescent)).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('option.category.sleep'));
    expect(screen.getByText('4 sessions')).toBeTruthy();
    fireEvent.press(screen.getByTestId('btn.search.duration.10'));
    expect(screen.getByTestId(TID.Option.SearchSleepDescent)).toBeTruthy();

    fireEvent.press(screen.getByTestId('btn.search.clear'));
    expect(screen.getByTestId('option.category.all').props.accessibilityState).toEqual({ selected: true });
  });

  it('offers the latest saved session directly before the first practice', async () => {
    mockLibraryState.favorites = ['sleep-descent', 'sleep-quick-fall'];
    mockIsPlus = true;
    await renderInWorld('profile', 'dawn');
    expect(screen.getByTestId('btn.profile.favorites')).toHaveTextContent('Favorites · 2');
    expect(screen.queryByTestId('profile.empty-glass')).toBeNull();
    expect(screen.queryByTestId('profile.calendar-glass')).toBeNull();
    expect(screen.getByTestId('profile.return.title')).toHaveTextContent('Falling asleep in five');
    fireEvent.press(screen.getByTestId('profile.return.cta'));
    expect(mockPush).toHaveBeenCalledWith('/player/sleep-quick-fall?intent=resume');
  });

  it('separates weekly and all-time totals, with the right singular', async () => {
    mockLibraryState.practiceLog = [{ dateISO: '2026-08-24', seconds: 60 }];
    await renderInWorld('profile', 'dawn');
    expect(screen.queryByTestId('profile.all-time')).toBeNull();
    fireEvent.press(screen.getByTestId('btn.profile.calendar'));
    expect(screen.getByTestId('profile.all-time')).toHaveTextContent('All time · 1 min');
    expect(screen.getByTestId('profile.longest')).toHaveTextContent(/^Best streak · 1 day$/);
  });

  it('keeps resume on the latest matching history row unless the mini-player owns it', async () => {
    mockProgress['sleep-descent'] = { positionSec: 160, lastPlayedISO: '2026-08-25', completedCount: 0 };
    const entry = { dateISO: '2026-08-24', sessionId: 'sleep-descent', seconds: 600 };
    mockLibraryState.practiceLog = [entry, entry];
    const view = await renderInWorld('history', 'dawn');
    expect(screen.getAllByText('Bringing the breath down')).toHaveLength(2);
    expect(screen.getByTestId('btn.history.resume')).toHaveTextContent('Resume · 7:20');
    fireEvent.press(screen.getByTestId('btn.history.resume'));
    expect(mockPush).toHaveBeenCalledWith('/player/sleep-descent?intent=resume');
    mockPlaying = true;
    view.rerender(<HistoryScreen />);
    expect(screen.queryByTestId('btn.history.resume')).toBeNull();
    expect(screen.getAllByText('Bringing the breath down')).toHaveLength(2);
    view.rerender(<ProfileTab />);
    expect(screen.queryByTestId('profile.return.cta')).toBeNull();
    expect(screen.getByTestId('profile.calendar-glass')).toBeTruthy();
  });

  it('keeps Search content above the tab bar and names the page', async () => {
    await renderInWorld('search', 'constellation');

    expect(screen.getByTestId(TID.Screen.Search).props.contentContainerStyle).toEqual(
      expect.objectContaining({ paddingBottom: 96 })
    );
    expect(screen.getByRole('header', { name: 'Search' })).toBeTruthy();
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
    expect(screen.getByTestId(`${prefix}.method`)).toHaveTextContent(/^10 min · Breathing$/);
    expect(screen.getByTestId(`${prefix}.thumbnail.artwork`, { includeHiddenElements: true })).toBeTruthy();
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
      '10 min'
    );
    expect(screen.getByTestId('profile.return.cta')).toHaveTextContent('View session');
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
