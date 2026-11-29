/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { TID } from '@/shared/platform/testIDs';

// Mock mode is read once when the card loads, so this file runs the card in mock mode.
// The reset action is drawn only while no user is signed in.
const mockCalls: string[] = [];
const mockReplace = jest.fn((href: string) => { mockCalls.push(`replace ${href}`); });

jest.mock('react-native', () => jest.requireActual('@/tests/react-native-stub'));
jest.mock('expo-router', () => ({ router: { replace: (href: string) => mockReplace(href) } }));
jest.mock('@/shared/platform/env', () => ({ isMockModeEnabled: () => true }));
jest.mock('@/shared/auth/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
jest.mock('@/shared/platform/HostDataReloadContext', () => ({ useHostDataReload: () => null }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'dark' }) }));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/i18n/LanguageContext', () => ({ useLanguage: () => ({ language: 'en' }) }));
jest.mock('@/components/auth/GoogleSignInButton', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/auth/AppleSignInButton', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/auth/EmailVerificationBanner', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/auth/EmailVerificationDialog', () => ({ EmailVerificationPendingDialog: () => null, EmailVerificationSuccessDialog: () => null }));
jest.mock('@/components/auth/AuthBottomSheet', () => ({ AuthBottomSheet: () => null }));
jest.mock('@/shared/ui/DreamIcons', () => ({ EyeIcon: () => null, EyeOffIcon: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/shared/network/supabase', () => ({ isSupabaseConfigured: true }));
jest.mock('@/shared/auth/navigationIntents', () => ({
  clearStayOnSettingsIntent: () => { mockCalls.push('clear return'); },
  requestStayOnSettingsIntent: jest.fn(),
}));
jest.mock('@/shared/auth/auth', () => ({
  requestPasswordReset: jest.fn(),
  resendVerificationEmail: jest.fn(),
  signInMock: jest.fn(),
  signInWithEmailPassword: jest.fn(),
  signOut: jest.fn(),
  signUpWithEmailPassword: jest.fn(),
  resetMockTestState: async () => { mockCalls.push('reset'); },
}));

const { EmailAuthCard } = require('../EmailAuthCard') as typeof import('../EmailAuthCard');

async function pressReset() {
  await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.MockResetState)); });
}

describe('EmailAuthCard mock reset', () => {
  beforeEach(() => { mockCalls.length = 0; mockReplace.mockClear(); });
  afterEach(cleanup);

  it("reloads the host's guest state, then goes to the host's destination", async () => {
    const reloadGuest = jest.fn(async () => { mockCalls.push('reload guest'); });
    render(<EmailAuthCard returnTo="/settings" mockReset={{ reloadGuest, destination: '/onboarding' }} />);
    await pressReset();
    expect(mockCalls).toEqual(['reset', 'reload guest', 'clear return', 'replace /onboarding']);
  });

  it('stays on the card when the host passes no mock reset (Lucid)', async () => {
    render(<EmailAuthCard returnTo="/lucid/account" />);
    await pressReset();
    expect(mockCalls).toEqual(['reset', 'clear return']);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
