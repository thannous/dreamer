import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen, waitFor } from '@testing-library/react-native-legacy';
import React from 'react';

import BreatheTab from '@/app/(drawer)/(tabs)/breathe';
import type { BreathingPatternId } from '@/content/breathing';
import { WORLD_BY_ID, type WorldId } from '@/constants/worlds';
import { WorldProvider } from '@/context/WorldContext';
import { TID } from '@/lib/testIDs';
import { StorageKey } from '@/services/storageService';

const mockPush = jest.fn();

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useIsFocused: () => true,
}));

jest.mock('@/context/SubscriptionContext', () => ({
  useSubscription: () => ({
    gateForPattern: () => ({ allowed: true }),
    openPaywall: jest.fn(),
  }),
}));

jest.mock('@/hooks/useCompactLayout', () => ({
  useCompactLayout: () => false,
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

jest.mock('@/hooks/useTabBarInset', () => ({
  useTabBarInset: () => 96,
}));

jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren<{ theme: string }>) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));

describe('world-aware breathing options', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockPush.mockClear();
  });

  it.each([
    ['constellation', 'calm', 'Calming'],
    ['dawn', 'coherent', 'Coherent breathing'],
    ['forest', 'box', 'Box breathing'],
  ] as const)(
    'puts the %s signature first, one drawn rhythm per option, under its own painting',
    async (worldId: WorldId, signaturePatternId: BreathingPatternId, patternName: string) => {
      await AsyncStorage.setItem(StorageKey.world, JSON.stringify(worldId));

      const view = render(<BreatheTab />, {
        wrapper: ({ children }) => <WorldProvider>{children}</WorldProvider>,
      });

      await waitFor(() =>
        expect(screen.getAllByRole('button')[0]).toHaveTextContent(new RegExp(patternName))
      );

      const options = screen.getAllByRole('button');
      expect(options[0].props.testID).toBe(
        signaturePatternId === 'calm' ? TID.Option.BreatheCalm : `option.breathe.${signaturePatternId}`
      );
      expect(options).toHaveLength(4);
      expect(screen.getAllByTestId(/^breathe\.trace\./, { includeHiddenElements: true })).toHaveLength(4);
      expect(screen.getByRole('button', { name: /Breathe in 4 s, Breathe out 6 s/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Breathe in 4 s, Hold 7 s, Breathe out 8 s/ })).toBeTruthy();
      expect(view.root.findAllByProps({ testID: 'page.painting.image' })[0].props.source)
        .toBe(WORLD_BY_ID[worldId].artwork.trainer);
    }
  );
});
