import { render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import RootLayout from '@/app/_layout';
import * as SplashScreen from 'expo-splash-screen';

jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-router', () => ({
  useSegments: () => ['(drawer)', '(tabs)'],
  usePathname: () => '/',
  useGlobalSearchParams: () => ({}),
  Stack: () =>
    jest.requireActual('react').createElement(jest.requireActual('react-native').View, {
      testID: 'root-stack',
    }),
}));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(async () => {}) }));
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: React.PropsWithChildren) =>
    jest.requireActual('react').createElement(
      jest.requireActual('react-native').View,
      null,
      children
    ),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: React.PropsWithChildren) =>
    jest.requireActual('react').createElement(
      jest.requireActual('react-native').View,
      null,
      children
    ),
}));

jest.mock('@/components/player/MiniPlayer', () => ({ MiniPlayer: () => null, isCompactPlayerScreen: () => false }));

jest.mock('@/components/library/LibraryPersistenceNotice', () => ({ LibraryPersistenceNotice: () => null }));

jest.mock('@/context/BreathContext', () => ({
  BreathProvider: ({ children }: React.PropsWithChildren) => children,
}));
jest.mock('@/context/LanguageContext', () => ({
  LanguageProvider: ({ children }: React.PropsWithChildren) => children,
}));
jest.mock('@/context/LibraryContext', () => ({
  LibraryProvider: ({ children }: React.PropsWithChildren) => children,
}));
let mockOnboardingLoaded = true;
jest.mock('@/context/OnboardingContext', () => ({
  OnboardingProvider: ({ children }: React.PropsWithChildren) => children,
  useOnboarding: () => ({ loaded: mockOnboardingLoaded, state: { completed: true } }),
}));
jest.mock('@/context/PlayerContext', () => ({
  usePlayerState: () => ({ session: null, status: 'idle' }),
  PlayerProvider: ({ children }: React.PropsWithChildren) => children,
}));
jest.mock('@/context/SettingsContext', () => ({
  SettingsProvider: ({ children }: React.PropsWithChildren) => children,
}));
jest.mock('@/context/SubscriptionContext', () => ({
  SubscriptionProvider: ({ children }: React.PropsWithChildren) => children,
}));
jest.mock('@/context/ThemeContext', () => ({
  ThemeScope: ({ children }: React.PropsWithChildren) => children,
  ThemeProvider: ({ children }: React.PropsWithChildren) => children,
  useTheme: () => ({
    mode: 'dark',
    colors: { background: '#03040D' },
    loaded: true,
  }),
}));
jest.mock('@/context/WorldContext', () => ({
  WorldProvider: ({ children }: React.PropsWithChildren) => children,
  useWorld: () => {
    const world = jest.requireActual('@/constants/worlds').WORLD_BY_ID.constellation;
    return { loaded: true, world, presentationWorld: world };
  },
}));
jest.mock('@/context/WorldPurchaseContext', () => ({
  WorldPurchaseProvider: ({ children }: React.PropsWithChildren) => children,
  useWorldPurchases: () => {
    throw new Error('Root startup must not read commercial readiness');
  },
}));

describe('root startup', () => {
  beforeEach(() => {
    mockOnboardingLoaded = true;
    jest.mocked(SplashScreen.hideAsync).mockClear();
  });

  it('hides the splash without waiting for world purchases', async () => {
    await render(<RootLayout />);

    expect(screen.getByTestId('root-stack')).toBeTruthy();
    await waitFor(() => expect(SplashScreen.hideAsync).toHaveBeenCalled());
  });

  // The first screen is chosen from onboarding (Home or Welcome) as the stack mounts,
  // so no startup screen is shown and then replaced under the user's finger (#660).
  it('keeps the splash and mounts no screen until onboarding is read', async () => {
    mockOnboardingLoaded = false;
    await render(<RootLayout />);

    expect(screen.queryByTestId('root-stack')).toBeNull();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  });
});
