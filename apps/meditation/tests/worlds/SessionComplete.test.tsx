import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native-legacy';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import SessionCompleteScreen from '@/app/session-complete';
import { Themes } from '@/constants/theme';
import { WORLD_BY_ID } from '@/constants/worlds';
import { WorldProvider } from '@/context/WorldContext';
import { TID } from '@/lib/testIDs';
import { StorageKey } from '@/services/storageService';

const mockDismissTo = jest.fn();
const mockPush = jest.fn();
let mockSeconds: string | undefined;
let mockEnabled = false;

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('@/context/SettingsContext', () => ({
  useSettings: () => ({ loaded: true, reminders: { enabled: mockEnabled } }),
}));

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ id: 'sleep-descent', listenedSec: mockSeconds }),
  useRouter: () => ({ dismissTo: mockDismissTo, push: mockPush }),
}));

jest.mock('@/context/WorldPurchaseContext', () => ({
  useWorldPurchases: () => ({
    loaded: true,
    isWorldOwned: (worldId: string) =>
      ['constellation', 'dawn', 'forest'].includes(worldId),
  }),
}));

jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren<{ theme: string }>) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));

describe('immersive session completion', () => {
  beforeEach(() => {
    mockSeconds = undefined;
    mockEnabled = false;
  });

  it.each([['0', '0 min'], ['539', '8 min 59 s']])('reports %s s heard without crediting a seek', (seconds, duration) => {
    mockSeconds = seconds;
    render(<SessionCompleteScreen />);
    expect(screen.getByTestId('complete.record')).toHaveTextContent(`${duration} · Constellation`);
    expect(screen.getByText('Playback ended')).toBeTruthy();
    expect(screen.getByText(/less than 90%/)).toBeTruthy();
    expect(screen.queryByTestId('btn.complete.reminder')).toBeNull();
  });

  it('offers a reminder after a credited practice without asking for permission on its own', () => {
    mockSeconds = '540';
    const view = render(<SessionCompleteScreen />);
    expect(screen.getByTestId('complete.record')).toHaveTextContent('9 min · Constellation');
    expect(screen.getByText('Session complete')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('btn.complete.reminder'));
    expect(mockPush).toHaveBeenCalledWith('/settings/reminders');
    mockEnabled = true;
    view.rerender(<SessionCompleteScreen />);
    expect(screen.queryByTestId('btn.complete.reminder')).toBeNull();
  });

  it('stays dark after a night practice instead of dazzling the listener', () => {
    const view = render(<SessionCompleteScreen />);
    const grounds = view.root.findAll((node) => node.type === View)
      .map((node) => StyleSheet.flatten(node.props.style)?.backgroundColor);
    expect(grounds).toContain(Themes.dark.background);
    expect(grounds).not.toContain(Themes.light.background);
  });

  it('renders the selected world completion artwork and preserves the exit CTA', async () => {
    await AsyncStorage.setItem(StorageKey.world, JSON.stringify('dawn'));

    const view = render(
      <WorldProvider>
        <SessionCompleteScreen />
      </WorldProvider>
    );

    await waitFor(() =>
      expect(view.UNSAFE_getByType(Image).props.source).toBe(WORLD_BY_ID.dawn.artwork.completion)
    );

    expect(screen.getByTestId(TID.Screen.SessionComplete)).toBeTruthy();
    expect(screen.getByTestId('complete.record')).toHaveTextContent('10 min · Inner dawn');
    expect(screen.queryByTestId('complete.rest')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Record a dream' })).toBeNull();
    expect(screen.queryByText(/days in a row/i)).toBeNull();
    expect(screen.queryByText('world.dawn.progress.discovery')).toBeNull();
    const finish = screen.getByTestId('btn.complete.home');
    expect(finish.props.accessibilityRole).toBe('button');
    expect(finish.props.accessibilityLabel ?? 'Back to home').toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to home' })).toBeTruthy();
    fireEvent.press(finish);

    expect(mockDismissTo).toHaveBeenCalledWith('/(drawer)/(tabs)');
  });
});
