import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native-legacy';
import { StatusBar } from 'expo-status-bar';
import React from 'react';

import OnboardingLayout from '@/app/(onboarding)/_layout';
import BreathIntroStep from '@/app/(onboarding)/breath-intro';
import ExperienceStep from '@/app/(onboarding)/experience';
import GoalsStep from '@/app/(onboarding)/goals';
import IntentionStep from '@/app/(onboarding)/intention';
import ReminderStep from '@/app/(onboarding)/reminder';
import WelcomeScreen from '@/app/welcome';
import { BreathProvider } from '@/context/BreathContext';
import { OnboardingProvider } from '@/context/OnboardingContext';
import { SettingsProvider } from '@/context/SettingsContext';
import { TID } from '@/lib/testIDs';
import { StorageKey } from '@/services/storageService';

let mockIsFocused = true;
const mockReset = jest.fn();
const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const { View } = jest.requireActual('react-native');
  return {
    Stack: () => <View />,
    Redirect: ({ href }: { href: string }) => <View testID={`redirect.${href}`} />,
    useIsFocused: () => mockIsFocused,
    useNavigation: () => ({ getState: () => ({ stale: false }), reset: mockReset }),
    useRouter: () => ({
      push: mockPush,
      replace: jest.fn(),
      back: jest.fn(),
      canGoBack: () => true,
    }),
  };
});

jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));

jest.mock('expo-video', () => ({
  VideoView: jest.requireActual('react-native').View,
  useVideoPlayer: () => ({ play: jest.fn(), pause: jest.fn() }),
}));

jest.mock('@/services/audioService', () => ({
  configureLocalCueSession: jest.fn(() => Promise.resolve()),
  createLocalCuePlayer: jest.fn(() => ({ id: 'breath-cue' })),
  pause: jest.fn(),
  play: jest.fn(),
  release: jest.fn(),
  seekTo: jest.fn(() => Promise.resolve()),
  setVolume: jest.fn(),
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

const Providers = ({ children }: React.PropsWithChildren) => (
  <SettingsProvider>
    <OnboardingProvider>
      <BreathProvider>{children}</BreathProvider>
    </OnboardingProvider>
  </SettingsProvider>
);

// The providers read storage on mount; let that settle before asserting.
async function renderScreen(Screen: React.ComponentType) {
  const view = render(<Screen />, { wrapper: Providers });
  await act(async () => {});
  return view;
}

afterEach(() => {
  mockIsFocused = true;
});

// Welcome and intention are night scenes in both device
// themes: they set light icons while shown, and give the status bar back to the
// root theme once another screen is focused, since they stay mounted under it.
describe.each([
  ['welcome', WelcomeScreen],
  ['intention', IntentionStep],
])('%s status bar', (_name, Screen) => {
  it('sets light icons while focused', async () => {
    const view = await renderScreen(Screen);
    expect(view.UNSAFE_getByType(StatusBar).props.style).toBe('light');
  });

  it('renders no status bar once unfocused', async () => {
    mockIsFocused = false;
    const view = await renderScreen(Screen);
    expect(view.UNSAFE_queryByType(StatusBar)).toBeNull();
  });
});

// Breath intro and goals follow the device theme, so on a light device a light
// status bar from the group would leave white icons on a light ground.
describe('theme-following onboarding steps', () => {
  it('leave the status bar to the root theme', async () => {
    expect(render(<OnboardingLayout />).UNSAFE_queryByType(StatusBar)).toBeNull();
    expect((await renderScreen(BreathIntroStep)).UNSAFE_queryByType(StatusBar)).toBeNull();
    expect((await renderScreen(GoalsStep)).UNSAFE_queryByType(StatusBar)).toBeNull();
  });
});

describe('two-step practice setup', () => {
  it('moves from the chosen goal directly to duration and makes home the only root route', async () => {
    const view = await renderScreen(GoalsStep);
    expect(screen.getByLabelText('Step 1 of 2')).toBeTruthy();
    fireEvent.press(screen.getByTestId('option.onboarding.goal.focus'));
    fireEvent.press(screen.getByTestId(TID.Button.OnboardingContinue));
    expect(mockPush).toHaveBeenCalledWith('/intention');
    view.rerender(<IntentionStep />);
    expect(screen.getByLabelText('Step 2 of 2')).toBeTruthy();
    await act(async () => { fireEvent.press(screen.getByTestId(TID.Button.OnboardingContinue)); });
    expect(mockReset).toHaveBeenCalledWith({
      stale: false, index: 0, routes: [{ name: '(drawer)' }],
    });
    const data = await AsyncStorage.getItem(StorageKey.onboarding);
    expect(JSON.parse(data!)).toMatchObject({
      completed: true, goals: ['focus'], dailyIntentionMin: 10, experience: null,
    });
    expect(await AsyncStorage.getItem(StorageKey.reminders)).toBeNull();
  });

  it.each([
    [ExperienceStep, '/(drawer)/(tabs)'],
    [ReminderStep, '/settings/reminders'],
  ] as const)('preserves established users at old entry points', async (Step, href) => {
    await AsyncStorage.setItem(StorageKey.onboarding, JSON.stringify({ completed: true }));
    const view = await renderScreen(Step);
    expect(view.getByTestId(`redirect.${href}`)).toBeTruthy();
    expect(view.UNSAFE_queryByType(StatusBar)).toBeNull();
  });
});
