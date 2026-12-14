import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native-legacy';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AiConsentModal, AiConsentModalHost } from '@/apps/dreamer/core/ui/AiConsentModal';
import { hasAiConsent, requestAiConsent, resetAiConsentCacheForTests } from '@/apps/dreamer/core/lib/aiConsent';
import fr from '@/shared/i18n/locales/fr';
import { TID } from '@/shared/platform/testIDs';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const mockOpenURL = jest.fn(() => Promise.resolve());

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
    Alert: { alert: () => undefined },
    findNodeHandle: () => 1,
    Linking: { openURL: (...args: unknown[]) => mockOpenURL(...args) },
    Modal: MockModal,
    Platform: {
      OS: 'ios',
      select: (values: Record<string, unknown>) => values.ios ?? values.default,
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
    View: createNativeElement('View'),
  };
});

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const AnimatedView = ({ children, ...props }: { children?: React.ReactNode }) =>
    React.createElement('View', props, children);
  return {
    __esModule: true,
    default: {
      View: AnimatedView,
    },
    Easing: { bezier: () => undefined },
    cubicBezier: () => 'cubic-bezier(0.23, 1, 0.32, 1)',
  };
});

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => children ?? null,
  Circle: () => null,
  Defs: () => null,
  Ellipse: () => null,
  LinearGradient: () => null,
  Path: () => null,
  RadialGradient: () => null,
  Stop: () => null,
}));

jest.mock('expo-blur', () => ({
  BlurView: () => null,
}));

jest.mock('@/shared/ui/motion/PressableScale', () => ({
  // The accept button is a PressableScale: the same stand-in as the Pressable above.
  PressableScale: ({ children, ...props }: { children?: React.ReactNode }) => {
    const { Pressable } = require('react-native');
    return <Pressable {...props}>{children}</Pressable>;
  },
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => {
    const { Text } = require('react-native');
    return <Text>{name}</Text>;
  },
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    colors: {},
    mode: 'dark',
    shadows: { xl: {} },
  }),
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    text: { primary: '#fff', secondary: '#ccc', tertiary: '#888' },
    accent: { base: '#D4A574', strong: '#9A6332', soft: '#EAD4B4', text: '#EAD4B4' },
    surface: { raised: '#14131A', soft: '#222', border: '#333', borderStrong: '#444' },
    action: { primary: '#D4A574', primaryBorder: '#EAD4B4', primaryText: '#3B2412' },
  }),
}));

jest.mock('@/shared/design/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => true,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const mockCopy: Record<string, string> = {
  'ai_consent.title': 'Donner vie à ton rêve ?',
  'ai_consent.message': fr['ai_consent.message'],
  'ai_consent.accept': 'Accepter et continuer',
  'ai_consent.decline': 'Pas maintenant',
  'ai_consent.details_show': fr['ai_consent.details_show'],
  'ai_consent.details_hide': fr['ai_consent.details_hide'],
  'ai_consent.details_sent_title': fr['ai_consent.details_sent_title'],
  'ai_consent.details_sent_body': fr['ai_consent.details_sent_body'],
  'ai_consent.details_when_title': fr['ai_consent.details_when_title'],
  'ai_consent.details_when_body': fr['ai_consent.details_when_body'],
  'settings.legal.privacyPolicy': 'Politique de confidentialité',
};

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    currentLang: 'fr',
    t: (key: string) => mockCopy[key] ?? key,
  }),
}));

describe('AiConsentModal', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetAiConsentCacheForTests();
    await AsyncStorage.clear();
  });

  it('renders the Noctalia modal with title, message, privacy policy link and actions', () => {
    const onAccept = jest.fn();
    const onDecline = jest.fn();
    const view = render(<AiConsentModal visible onAccept={onAccept} onDecline={onDecline} />);

    expect(view.getByText('Donner vie à ton rêve ?')).toBeTruthy();
    expect(view.getByText(/^Noctalia utilise l’IA pour analyser ton rêve\./)).toBeTruthy();
    expect(view.getByText(/Noctalia peut envoyer ton récit aux modèles Gemini de Google pour illustrer et comprendre ton rêve\.$/)).toBeTruthy();
    expect(view.queryByText(/Anthropic/)).toBeNull();
    expect(view.getByText(/Ni ton nom, ni ton e-mail, ni ton compte ne sont joints à ton récit\./)).toBeTruthy();
    expect(view.getByText(/Ton journal fonctionne sans IA, et tu peux changer d’avis à tout moment dans Paramètres\./)).toBeTruthy();
    expect(view.queryByTestId(TID.Component.AiConsentDetails)).toBeNull();
    expect(view.queryByText(/de façon chiffrée/)).toBeNull();

    fireEvent.press(view.getByTestId(TID.Button.AiConsentPrivacyPolicy));
    expect(mockOpenURL).toHaveBeenCalledWith('https://noctalia.app/fr/politique-confidentialite/');

    fireEvent.press(view.getByTestId(TID.Button.AiConsentAccept));
    expect(onAccept).toHaveBeenCalledTimes(1);

    fireEvent.press(view.getByTestId(TID.Button.AiConsentDecline));
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it('keeps the details folded until asked, then names what is sent and when', () => {
    const view = render(<AiConsentModal visible onAccept={jest.fn()} onDecline={jest.fn()} />);

    expect(view.queryByTestId(TID.Component.AiConsentDetails)).toBeNull();

    fireEvent.press(view.getByTestId(TID.Button.AiConsentDetailsToggle));
    expect(view.getByText(fr['ai_consent.details_sent_title'])).toBeTruthy();
    expect(view.getByText(/Google ou Anthropic peuvent analyser ton rêve/)).toBeTruthy();
    expect(view.getByText(/de façon chiffrée/)).toBeTruthy();
    expect(view.getByText(fr['ai_consent.details_when_title'])).toBeTruthy();
    expect(view.getByText(fr['ai_consent.details_when_body'])).toBeTruthy();
    expect(view.getAllByText(/Ton journal fonctionne sans IA/)).toHaveLength(1);
    expect(view.getByText(fr['ai_consent.details_hide'])).toBeTruthy();

    fireEvent.press(view.getByTestId(TID.Button.AiConsentDetailsToggle));
    expect(view.queryByTestId(TID.Component.AiConsentDetails)).toBeNull();
    expect(view.getByText(fr['ai_consent.details_show'])).toBeTruthy();
  });

  it('connects requestAiConsent to AiConsentModalHost and persists acceptance', async () => {
    const view = render(<AiConsentModalHost />);

    let resolved: boolean | null = null;
    const promise = requestAiConsent((key) => mockCopy[key] ?? key).then((res) => {
      resolved = res;
      return res;
    });

    await waitFor(() => expect(view.getByTestId(TID.Modal.AiConsent)).toBeTruthy());
    fireEvent.press(view.getByTestId(TID.Button.AiConsentAccept));

    await expect(promise).resolves.toBe(true);
    expect(resolved).toBe(true);
    await expect(hasAiConsent()).resolves.toBe(true);
  });

  it('resolves false without granting when declined from AiConsentModalHost', async () => {
    const view = render(<AiConsentModalHost />);

    const promise = requestAiConsent((key) => mockCopy[key] ?? key);

    await waitFor(() => expect(view.getByTestId(TID.Modal.AiConsent)).toBeTruthy());
    fireEvent.press(view.getByTestId(TID.Button.AiConsentDecline));

    await expect(promise).resolves.toBe(false);
    await expect(hasAiConsent()).resolves.toBe(false);
  });
});
