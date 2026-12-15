/* @jest-environment jsdom */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const {
  mockGetMockMode,
  mockSetMockMode,
  mockSetCurrentUser,
  mockSetAccountCreated,
  mockSetStayOnSettings,
  mockGetAuthChangeHandler,
  mockGetCurrentUser,
  mockWasAccountCreatedOnDevice,
  mockOnAuthChange,
  mockClearRemoteDreamStorage,
  mockConsumeStayOnSettingsIntent,
  mockRouterReplace,
  mockCreateCircuitBreaker,
  mockGetSession,
  mockRefreshSession,
} = ((factory: any) => factory())(() => {
  let mockMode = true;
  let currentUser: any = null;
  let accountCreated = false;
  let stayOnSettings = false;
  let authChangeHandler:
    | ((nextUser: any, session?: { access_token?: string | null }) => Promise<void> | void)
    | null = null;

  const mockGetCurrentUser = jest.fn(() => Promise.resolve(currentUser));
  const mockWasAccountCreatedOnDevice = jest.fn(() => Promise.resolve(accountCreated));
  const mockOnAuthChange = jest.fn((handler: typeof authChangeHandler) => {
    authChangeHandler = handler;
    return () => {};
  });

  const mockClearRemoteDreamStorage = jest.fn();
  const mockConsumeStayOnSettingsIntent = jest.fn(() =>
    stayOnSettings ? '/settings' : null
  );
  const mockRouterReplace = jest.fn();

  const mockCreateCircuitBreaker = jest.fn(() => ({
    shouldBlock: () => false,
    record: jest.fn(),
  }));

  const mockGetSession = jest.fn().mockResolvedValue({ data: { session: null } });
  const mockRefreshSession = jest.fn().mockResolvedValue(undefined);

  return {
    mockGetMockMode: () => mockMode,
    mockSetMockMode: (value: boolean) => {
      mockMode = value;
    },
    mockSetCurrentUser: (user: any) => {
      currentUser = user;
    },
    mockSetAccountCreated: (value: boolean) => {
      accountCreated = value;
    },
    mockSetStayOnSettings: (value: boolean) => {
      stayOnSettings = value;
    },
    mockGetAuthChangeHandler: () => authChangeHandler,
    mockGetCurrentUser,
    mockWasAccountCreatedOnDevice,
    mockOnAuthChange,
    mockClearRemoteDreamStorage,
    mockConsumeStayOnSettingsIntent,
    mockRouterReplace,
    mockCreateCircuitBreaker,
    mockGetSession,
    mockRefreshSession,
  };
});

let mockIsLucidTrainer = false;

jest.mock('@/shared/platform/env', () => ({
  isMockModeEnabled: () => mockGetMockMode(),
}));

jest.mock('@/shared/auth/auth', () => ({
  getCurrentUser: mockGetCurrentUser,
  onAuthChange: mockOnAuthChange,
  wasAccountCreatedOnDevice: mockWasAccountCreatedOnDevice,
}));

jest.mock('@/shared/network/circuitBreaker', () => ({
  createCircuitBreaker: mockCreateCircuitBreaker,
}));

jest.mock('@/shared/platform/appVariant', () => ({
  get isLucidTrainer() {
    return mockIsLucidTrainer;
  },
}));

const mockConsumeReturnToPaywallTrigger = jest.fn((): string | null => null);
jest.mock('@/shared/auth/navigationIntents', () => ({
  consumeStayOnSettingsDestination: mockConsumeStayOnSettingsIntent,
  peekReturnToPaywallTrigger: () => mockConsumeReturnToPaywallTrigger(),
  clearStayOnSettingsIntent: jest.fn(),
}));

jest.mock('@/shared/network/supabase', () => ({
  supabase: {
    auth: {
      getSession: mockGetSession,
      refreshSession: mockRefreshSession,
    },
  },
}));

jest.mock('expo-router', () => ({
  router: {
    replace: mockRouterReplace,
  },
}));

// Dreamer's wiring of the shared AuthProvider (moved from shared/auth/__tests__/AuthContext.test.tsx,
// same mocks): its paywall return and its account-switch cleanup of unsent chat drafts.
const { AuthProvider, useAuth } = require('@/shared/auth/AuthContext');
const { getPaywallReturnHref } = require('@/apps/dreamer/features/paywall/route');
const { clearUnsentDrafts, getUnsentDraft, setUnsentDraft } = require('@/apps/dreamer/features/chat/unsentDrafts');

// What Dreamer's root passes (apps/dreamer/core/ui/DreamerRootLayout.tsx): unsent chat drafts first, then the journal cleanup.
const dreamerAccountSwitch = () => {
  clearUnsentDrafts();
  return mockClearRemoteDreamStorage();
};

describe('AuthContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetMockMode(true);
    mockSetCurrentUser(null);
    mockSetAccountCreated(false);
    mockSetStayOnSettings(false);
    mockIsLucidTrainer = false;
    mockConsumeReturnToPaywallTrigger.mockReturnValue(null);
  });

  it('given a pending paywall return__when user loads__then goes back to the paywall with its trigger', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });
    mockSetStayOnSettings(true);
    mockConsumeReturnToPaywallTrigger.mockReturnValueOnce('analysis_limit');

    // The host (Dreamer's and Lucid's root layouts) supplies the paywall return.
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider getSignedInReturnHref={getPaywallReturnHref}>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockRouterReplace).toHaveBeenCalledTimes(1);
    expect(mockRouterReplace).toHaveBeenCalledWith({ pathname: '/paywall', params: { trigger: 'analysis_limit' } });
  });

  it('given auth change to new user__when onAuthChange fires__then runs the host cleanup and updates state', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider onAccountSwitch={dreamerAccountSwitch}>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await waitFor(() => {
      expect(mockOnAuthChange).toHaveBeenCalled();
    });

    const handler = mockGetAuthChangeHandler();
    expect(typeof handler).toBe('function');
    setUnsentDraft('user-1:client:dream-a', 'Pourquoi cette porte bleue ?');

    await act(async () => {
      await handler?.({ id: 'user-2', email: 'next@example.com', app_metadata: {}, user_metadata: {} }, { access_token: 'token' });
    });

    expect(mockClearRemoteDreamStorage).toHaveBeenCalled();
    expect(getUnsentDraft('user-1:client:dream-a')).toBeUndefined();
    expect(result.current.user?.id).toBe('user-2');
    expect(result.current.sessionReady).toBe(true);
  });

  it('given an unsent chat draft__when the user signs out__then the host clears the draft', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider onAccountSwitch={dreamerAccountSwitch}>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const handler = mockGetAuthChangeHandler();
    expect(typeof handler).toBe('function');
    setUnsentDraft('user-1:client:dream-a', 'Pourquoi cette porte bleue ?', { text: 'La porte ?', category: 'symbols' });

    await act(async () => {
      await handler?.({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} }, { access_token: 'token' });
    });
    expect(getUnsentDraft('user-1:client:dream-a')).toEqual({ text: 'Pourquoi cette porte bleue ?', suggestion: { text: 'La porte ?', category: 'symbols' } });

    await act(async () => {
      await handler?.(null);
    });

    expect(getUnsentDraft('user-1:client:dream-a')).toBeUndefined();
    expect(result.current.user).toBeNull();
  });

  it('given no host cleanup and an unsent chat draft__when the user signs out__then the draft is left alone', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    setUnsentDraft('user-1:client:dream-a', 'Pourquoi cette porte bleue ?');

    await act(async () => {
      await mockGetAuthChangeHandler()?.(null);
    });

    expect(getUnsentDraft('user-1:client:dream-a')).toEqual({ text: 'Pourquoi cette porte bleue ?' });
    expect(result.current.user).toBeNull();
    clearUnsentDrafts();
  });
});
