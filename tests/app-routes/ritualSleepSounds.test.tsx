/* @jest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

jest.mock('@/components/ui/DreamerBackground', () => ({ DreamerArtworkWindow: () => null, DreamerBackground: () => null }));

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockPlatform = 'android';
const originalFlag = process.env.EXPO_PUBLIC_SLEEP_SOUNDS_ENABLED;
const originalExpoOs = process.env.EXPO_OS;

jest.mock('react-native', () => ({
  ...jest.requireActual('../react-native-stub'),
  Platform: { get OS() { return mockPlatform; }, select: (options: Record<string, unknown>) => options[mockPlatform] ?? options.default },
}));

jest.mock('expo-router', () => ({
  router: { back: mockBack, push: mockPush },
  useLocalSearchParams: () => ({ id: 'starter' }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'dark',
    colors: {
      accent: '#d4a574',
      accentText: '#ead4b4',
      accentDark: '#9a6332',
      accentLight: '#ead4b4',
      backgroundCard: '#0d0b1c',
      backgroundSecondary: '#192344',
      backgroundDark: '#03040d',
      divider: '#514637',
      navbarBg: '#050510',
      navbarBorder: '#514637',
      navbarTextActive: '#fff9ef',
      navbarTextInactive: '#afa7bb',
      overlay: 'rgba(3,4,13,.88)',
      tags: { surreal: '#777', mystical: '#777', calm: '#777', noir: '#777' },
      textPrimary: '#fff9ef',
      textSecondary: '#b7aec9',
      textTertiary: '#8e84a7',
      textOnAccentSurface: '#3b2412',
      timeline: '#6b573d',
    },
    shadows: { lg: {} },
  }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    currentLang: 'en',
    t: (key: string) => key,
  }),
}));

jest.mock('@/apps/dreamer/core/ui/useScrollIdle', () => ({
  useScrollIdle: () => ({
    isScrolling: false,
    onScrollBeginDrag: jest.fn(),
    onScrollEndDrag: jest.fn(),
    onMomentumScrollBegin: jest.fn(),
    onMomentumScrollEnd: jest.fn(),
  }),
}));

jest.mock('@/apps/dreamer/core/ui/ScrollPerfContext', () => ({
  ScrollPerfProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/components/inspiration/AtmosphericBackground', () => ({
  AtmosphericBackground: () => null,
}));

jest.mock('@/apps/dreamer/core/ui/GlassCard', () => ({
  GlassCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/components/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));

jest.mock('@/apps/dreamer/core/preferences', () => ({
  getRitualStepProgress: jest.fn().mockResolvedValue(null),
  saveRitualPreference: jest.fn().mockResolvedValue(undefined),
  saveRitualStepProgress: jest.fn().mockResolvedValue(undefined),
}));

const { default: RitualDetailScreen } = require('@/app/ritual/[id]');

describe('ritual sleep sounds entry', () => {
  beforeEach(() => {
    mockPlatform = 'android';
    process.env.EXPO_PUBLIC_SLEEP_SOUNDS_ENABLED = 'false';
    process.env.EXPO_OS = 'unknown';
  });

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
    if (originalFlag === undefined) delete process.env.EXPO_PUBLIC_SLEEP_SOUNDS_ENABLED;
    else process.env.EXPO_PUBLIC_SLEEP_SOUNDS_ENABLED = originalFlag;
    if (originalExpoOs === undefined) delete process.env.EXPO_OS;
    else process.env.EXPO_OS = originalExpoOs;
  });

  it('does not expose the entry when the feature is unavailable', async () => {
    render(<RitualDetailScreen />);

    await waitFor(() => {
      expect(screen.queryByTestId('ritual-sleep-sounds')).toBeNull();
    });
  });

  it.each(['android', 'ios'])('opens the sleep sounds route on %s with an unknown build-time platform', async (platform) => {
    mockPlatform = platform;
    process.env.EXPO_PUBLIC_SLEEP_SOUNDS_ENABLED = 'true';
    render(<RitualDetailScreen />);

    const entry = await screen.findByTestId('ritual-sleep-sounds');
    expect(screen.getByText('Sleep ambience')).toBeTruthy();

    fireEvent.click(entry);

    expect(mockPush).toHaveBeenCalledWith('/sleep-sounds');
  });
  it.each(['web', 'unknown'])('hides the sleep entry on %s even when the flag is enabled', async (platform) => {
    mockPlatform = platform;
    process.env.EXPO_PUBLIC_SLEEP_SOUNDS_ENABLED = 'true';
    render(<RitualDetailScreen />);
    await waitFor(() => expect(screen.queryByTestId('ritual-sleep-sounds')).toBeNull());
    expect(mockPush).not.toHaveBeenCalled();
  });

});
