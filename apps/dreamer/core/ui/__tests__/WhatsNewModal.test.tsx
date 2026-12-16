import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native-legacy';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { RELEASES, compareVersions, releaseNotesFor } from '@/apps/dreamer/core/releaseNotes';
import { replayReleaseNotesForQa } from '@/apps/dreamer/core/qa/releaseNotesQaReplay';
import {
  WhatsNewModal,
  WhatsNewModalHost,
} from '@/apps/dreamer/core/ui/WhatsNewModal';
import de from '@/shared/i18n/locales/de';
import en from '@/shared/i18n/locales/en';
import es from '@/shared/i18n/locales/es';
import fr from '@/shared/i18n/locales/fr';
import italian from '@/shared/i18n/locales/it';
import pt from '@/shared/i18n/locales/pt';
import { TID } from '@/shared/platform/testIDs';

const mockNavigate = jest.fn();
type AnyFunction = (...args: any[]) => any;
const typedJestFn = <T extends AnyFunction>() => jest.fn() as jest.MockedFunction<T>;
const mockGetLastSeenReleaseNotesVersion = typedJestFn<() => Promise<string | null>>();
const mockSaveLastSeenReleaseNotesVersion = typedJestFn<
  (version: string) => Promise<void>
>();

let mockVersion: string | null = '4.2.0';
let mockMode: 'light' | 'dark' = 'dark';
let mockPlatformOS: 'ios' | 'android' | 'web' = 'ios';
let mockOnboardingStatus: 'not_started' | 'completed' | 'skipped' = 'completed';
let mockOnboardingLoading = false;
let mockOnboardingScope = 'guest:default';

jest.mock('react-native', () => {
  const React = require('react');
  const createNativeElement = (name: string) => {
    const NativeElement = ({ children, ...props }: { children?: React.ReactNode }) =>
      React.createElement(name, props, children);
    NativeElement.displayName = name;
    return NativeElement;
  };
  const MockModal = ({ children, visible }: { children?: React.ReactNode; visible: boolean }) =>
    visible ? React.createElement(React.Fragment, null, children) : null;
  const flatten = (style: unknown): Record<string, unknown> =>
    (Array.isArray(style) ? style : [style]).reduce<Record<string, unknown>>(
      (result, entry) => ({
        ...result,
        ...(Array.isArray(entry) ? flatten(entry) : entry && typeof entry === 'object' ? entry : {}),
      }),
      {}
    );

  return {
    AccessibilityInfo: { setAccessibilityFocus: () => undefined },
    findNodeHandle: () => 1,
    Modal: MockModal,
    Platform: {
      get OS() {
        return mockPlatformOS;
      },
      select: (values: Record<string, unknown>) => values[mockPlatformOS] ?? values.default,
    },
    Pressable: createNativeElement('Pressable'),
    ScrollView: createNativeElement('ScrollView'),
    StyleSheet: {
      absoluteFill: { position: 'absolute', inset: 0 },
      absoluteFillObject: { position: 'absolute', inset: 0 },
      create: <T,>(styles: T) => styles,
      flatten,
      hairlineWidth: 1,
    },
    Text: createNativeElement('Text'),
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
    View: createNativeElement('View'),
  };
});

jest.mock('expo-router', () => ({
  router: { navigate: (...args: unknown[]) => mockNavigate(...args) },
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => {
    const { Text } = require('react-native');
    return <Text>{name}</Text>;
  },
}));

jest.mock('@/apps/dreamer/features/onboarding/OnboardingContext', () => ({
  useOnboarding: () => ({
    loading: mockOnboardingLoading,
    scope: mockOnboardingScope,
    state: { status: mockOnboardingStatus },
  }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    colors: {},
    mode: mockMode,
    shadows: { xl: {} },
  }),
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: (_colors: unknown, mode: 'light' | 'dark') => ({
    text: { primary: mode === 'dark' ? '#fff' : '#222', secondary: '#777', tertiary: '#888' },
    accent: { base: '#D4A574', strong: '#9A6332', soft: '#EAD4B4', text: '#9A6332'},
    surface: { raised: mode === 'dark' ? '#14131A' : '#F5EADB', soft: '#eee', border: '#ddd', borderStrong: '#ccc' },
    action: { primary: '#D4A574', primaryBorder: '#EAD4B4', primaryText: '#3B2412' },
  }),
}));

jest.mock('@/shared/design/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => true,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('@/shared/platform/appVersion', () => ({ getAppVersion: () => mockVersion }));
jest.mock('@/shared/platform/env', () => ({
  isMockModeEnabled: () => true,
  isMockDogfoodPersistenceEnabled: () => false,
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, replacements?: Record<string, string | number>) => {
      let value = require('@/shared/i18n/locales/fr').default[key] ?? key;
      for (const [name, replacement] of Object.entries(replacements ?? {})) {
        value = value.replace(`{${name}}`, String(replacement));
      }
      return value;
    },
  }),
}));

jest.mock('@/apps/dreamer/core/preferences', () => ({
  getLastSeenReleaseNotesVersion: () => mockGetLastSeenReleaseNotesVersion(),
  saveLastSeenReleaseNotesVersion: (version: string) =>
    mockSaveLastSeenReleaseNotesVersion(version),
}));

describe('WhatsNewModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMode = 'dark';
    mockVersion = '4.2.0';
    mockPlatformOS = 'ios';
    mockOnboardingStatus = 'completed';
    mockOnboardingLoading = false;
    mockOnboardingScope = 'guest:default';
    mockGetLastSeenReleaseNotesVersion.mockResolvedValue(null);
    mockSaveLastSeenReleaseNotesVersion.mockResolvedValue(undefined);
  });

  it('renders the current release copy and exposes every dismissal path', () => {
    const onClose = jest.fn();
    const onPrimary = jest.fn();
    const view = render(
      <WhatsNewModal releases={releaseNotesFor(mockVersion, mockPlatformOS)} onClose={onClose} onPrimary={onPrimary} />
    );

    expect(view.getByText('NOUVEAUTÉS · 4.2.0')).toBeTruthy();
    expect(view.getByText('Noctalia 4.2 est là')).toBeTruthy();
    expect(view.getByText('Ta première étoile')).toBeTruthy();
    expect(view.getByText('Un symbole, deux histoires')).toBeTruthy();
    expect(view.getByText('L’estampe du mois')).toBeTruthy();
    expect(view.queryByText('Une réponse à la pleine lune')).toBeNull();

    fireEvent.press(view.getByTestId(TID.Button.WhatsNewPrimary));
    fireEvent.press(view.getByTestId(TID.Button.WhatsNewLater));
    fireEvent.press(view.getByTestId(TID.Button.WhatsNewClose));

    expect(onPrimary).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('names the current release series in every language title', () => {
    const series = RELEASES[0].version.split('.').slice(0, 2).join('.');
    for (const pack of [de, en, es, fr, italian, pt]) {
      const title = pack['release_notes.title'].replace('{version}', series);
      expect(title).toContain(`Noctalia ${series}`);
      expect(title.match(/\d+\.\d+/g)).toEqual([series]);
    }
  });

  it('keeps every entry in order and translates every feature in the six app languages', () => {
    for (const [index, release] of RELEASES.entries()) {
      expect(release.version).toMatch(/^\d+\.\d+\.\d+$/);
      if (index > 0) expect(compareVersions(RELEASES[index - 1].version, release.version)).toBeGreaterThan(0);
      expect(new Set(release.features.map(({ key }) => key)).size).toBe(release.features.length);
      for (const pack of [de, en, es, fr, italian, pt]) {
        for (const { key } of release.features) {
          expect(pack[`${key}.title`]?.trim()).toBeTruthy();
          expect(pack[`${key}.body`]?.trim()).toBeTruthy();
        }
      }
    }
  });

  it('does not announce an unreleased build, even on patch updates or incomplete version data', () => {
    expect(releaseNotesFor('4.1.12', 'ios').map(({ version }) => version)).toEqual(['4.1.0', '4.0.0']);
    expect(releaseNotesFor('4.2.0', 'android')[0].version).toBe('4.2.0');
    expect(compareVersions('4.10.0', '4.2.0')).toBeGreaterThan(0);
    for (const value of [null, '4.2.0-rc', '4.2', '3.2.1']) expect(releaseNotesFor(value, 'ios')).toEqual([]);
  });

  it.each(['ios', 'android', 'web'] as const)('shows applicable history on %s and saves the version of the introduction', async (os: typeof mockPlatformOS) => {
    mockPlatformOS = os;
    mockGetLastSeenReleaseNotesVersion.mockResolvedValue('4.1.0');
    const view = render(<WhatsNewModalHost ready />);
    fireEvent.press(await view.findByTestId(TID.Button.WhatsNewHistory));
    expect(view.getByText('Une réponse à la pleine lune')).toBeTruthy();
    expect(view.getByText('Des nuits bien comptées')).toBeTruthy();
    expect(view.getByText('Des étoiles au journal')).toBeTruthy();
    expect(Boolean(view.queryByText('Écrire sur un petit écran'))).toBe(os === 'android');
    expect(Boolean(view.queryByText('Ton avis, à ta façon'))).toBe(os === 'android');
    fireEvent.press(view.getByText('4.1.0'));
    expect(view.getByText('Atlas des constellations')).toBeTruthy();
    expect(Boolean(view.queryByText('Plus sans inscription'))).toBe(os !== 'web');
    expect(Boolean(view.queryByText('Le widget Dernier rêve'))).toBe(os === 'ios');
    fireEvent.press(view.getByText('4.0.0'));
    expect(view.getByText('Tes rêves en images')).toBeTruthy();
    expect(view.getByText('Un accueil plus clair')).toBeTruthy();
    expect(view.getByText('La pleine lune')).toBeTruthy();
    expect(view.getByText('Tes rêves en étoiles')).toBeTruthy();
    expect(view.getByText('240 symboles expliqués')).toBeTruthy();
    expect(view.getByText('Des cartes à gagner')).toBeTruthy();
    expect(Boolean(view.queryByText('Noctalia sur ton écran'))).toBe(os === 'ios');
    fireEvent.press(view.getByTestId(TID.Button.WhatsNewClose));
    expect(mockSaveLastSeenReleaseNotesVersion).toHaveBeenCalledWith('4.2.0');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('keeps the QA preview out of installed history and leaves the next real update unseen', async () => {
    mockVersion = '4.1.0';
    mockGetLastSeenReleaseNotesVersion.mockResolvedValue('4.1.0');
    const view = render(<WhatsNewModalHost ready />);
    await waitFor(() => expect(mockGetLastSeenReleaseNotesVersion).toHaveBeenCalled());
    act(() => replayReleaseNotesForQa());
    expect(view.getByText('Noctalia 4.2 est là')).toBeTruthy();
    fireEvent.press(view.getByTestId(TID.Button.WhatsNewClose));
    expect(mockSaveLastSeenReleaseNotesVersion).not.toHaveBeenCalled();
    expect(view.queryByTestId(TID.Modal.WhatsNew)).toBeNull();
  });

  it('does not replay the older introduction after a rollback', async () => {
    mockVersion = '4.1.0';
    mockGetLastSeenReleaseNotesVersion.mockResolvedValue('4.2.0');
    const view = render(<WhatsNewModalHost ready />);
    await act(async () => { await Promise.resolve(); });
    expect(view.queryByTestId(TID.Modal.WhatsNew)).toBeNull();
    expect(mockSaveLastSeenReleaseNotesVersion).not.toHaveBeenCalled();
  });

  it('keeps older releases in history without introducing them on a newer series', () => {
    mockVersion = '99.0.0';
    const view = render(<WhatsNewModalHost ready />);
    expect(mockGetLastSeenReleaseNotesVersion).not.toHaveBeenCalled();
    expect(view.queryByTestId(TID.Modal.WhatsNew)).toBeNull();
    expect(releaseNotesFor(mockVersion, 'ios').map(({ version }) => version)).toContain('4.2.0');
  });

  it('shows once after onboarding and persists the version before opening the journal', async () => {
    const view = render(<WhatsNewModalHost ready />);

    await waitFor(() => expect(view.getByTestId(TID.Modal.WhatsNew)).toBeTruthy());
    fireEvent.press(view.getByTestId(TID.Button.WhatsNewPrimary));

    expect(mockSaveLastSeenReleaseNotesVersion).toHaveBeenCalledWith('4.2.0');
    expect(mockNavigate).toHaveBeenCalledWith('/(tabs)/journal');
  });

  it('does not show during onboarding or after this release was seen', async () => {
    mockOnboardingStatus = 'not_started';
    const onboardingView = render(<WhatsNewModalHost ready />);
    expect(onboardingView.queryByTestId(TID.Modal.WhatsNew)).toBeNull();
    expect(mockGetLastSeenReleaseNotesVersion).not.toHaveBeenCalled();

    onboardingView.unmount();
    mockOnboardingStatus = 'skipped';
    mockGetLastSeenReleaseNotesVersion.mockResolvedValue('4.2.0');
    const seenView = render(<WhatsNewModalHost ready />);

    await waitFor(() => expect(mockGetLastSeenReleaseNotesVersion).toHaveBeenCalledTimes(1));
    expect(seenView.queryByTestId(TID.Modal.WhatsNew)).toBeNull();
  });

  it('marks release notes seen without interrupting a freshly completed onboarding', async () => {
    mockOnboardingStatus = 'not_started';
    const view = render(<WhatsNewModalHost ready />);

    expect(view.queryByTestId(TID.Modal.WhatsNew)).toBeNull();

    mockOnboardingStatus = 'completed';
    view.rerender(<WhatsNewModalHost ready />);

    await waitFor(() =>
      expect(mockSaveLastSeenReleaseNotesVersion).toHaveBeenCalledWith('4.2.0')
    );
    expect(mockGetLastSeenReleaseNotesVersion).not.toHaveBeenCalled();
    expect(view.queryByTestId(TID.Modal.WhatsNew)).toBeNull();
  });
});
