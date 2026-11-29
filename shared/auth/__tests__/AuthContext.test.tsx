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

// AuthContext no longer imports it; mocked so the no-host test can show it stays untouched.
const mockSetDreamMediaScope = jest.fn();
jest.mock('@/apps/dreamer/features/journal/media/dreamMediaService', () => ({ setDreamMediaScope: mockSetDreamMediaScope }));

const { AuthProvider, useAuth } = require('../AuthContext');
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

  it('given mock mode with user__when provider mounts__then exposes user and session ready', async () => {
    mockSetMockMode(true);
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user?.id).toBe('user-1');
    expect(result.current.sessionReady).toBe(true);
    expect(mockRouterReplace).not.toHaveBeenCalled();
  });

  it('given mock mode without user on a previously used device__when provider mounts__then keeps guest mode available', async () => {
    mockSetMockMode(true);
    mockSetCurrentUser(null);
    mockSetAccountCreated(true);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user).toBeNull();
    expect(result.current.sessionReady).toBe(false);
  });

  it('given stay-on-settings intent__when user loads__then navigates to settings', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });
    mockSetStayOnSettings(true);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(mockRouterReplace).toHaveBeenCalledWith('/settings');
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

  it('given no host return__when user loads__then goes to the settings destination without reading a paywall return', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });
    mockSetStayOnSettings(true);
    mockConsumeReturnToPaywallTrigger.mockReturnValue('analysis_limit');

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockConsumeReturnToPaywallTrigger).not.toHaveBeenCalled();
    expect(mockRouterReplace).toHaveBeenCalledTimes(1);
    expect(mockRouterReplace).toHaveBeenCalledWith('/settings');
  });

  it('given a Lucid auth intent__when user loads__then stays inside Lucid Trainer', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });
    mockConsumeStayOnSettingsIntent.mockReturnValueOnce('/lucid/(tabs)/settings');

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockRouterReplace).toHaveBeenCalledWith('/lucid/(tabs)/settings');
  });

  it('given user tier update__when setUserTierLocally called__then updates metadata', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      result.current.setUserTierLocally('plus');
    });

    expect(result.current.user?.app_metadata?.tier).toBe('plus');
    expect(result.current.user?.user_metadata?.tier).toBe('plus');
  });

  it('ignores an old getUser result and cache update after replacing the session for the same user', async () => {
    const free = { id: 'user-1', app_metadata: { tier: 'free' }, user_metadata: {} };
    const token = (sessionId: string, iat: number) =>
      ({ access_token: `header.${btoa(JSON.stringify({ session_id: sessionId, iat }))}.signature` });
    mockSetCurrentUser(free);
    const wrapper = ({ children }: React.PropsWithChildren) => <AuthProvider>{children}</AuthProvider>;
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const handler = mockGetAuthChangeHandler();
    await act(async () => { await handler?.(free, token('original', 1)); });
    const generation = result.current.sessionGeneration;
    await act(async () => { await handler?.(free, token('original', 2)); });
    expect(result.current.sessionGeneration).toBe(generation);

    let finish!: (user: typeof free) => void;
    mockGetCurrentUser.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    let oldRequest!: Promise<unknown>;
    await act(async () => { oldRequest = result.current.refreshUser(); });
    await act(async () => { await handler?.(free, token('replacement', 3)); });
    expect(result.current.sessionGeneration).not.toBe(generation);
    await act(async () => {
      finish({ ...free, app_metadata: { tier: 'plus' } });
      expect(await oldRequest).toBeNull();
      result.current.setUserTierLocally('plus', { userId: free.id, generation });
    });
    expect(result.current.user?.app_metadata?.tier).toBe('free');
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
    expect(getUnsentDraft('user-1:client:dream-a')).toBe('');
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
    setUnsentDraft('user-1:client:dream-a', 'Pourquoi cette porte bleue ?');

    await act(async () => {
      await handler?.({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} }, { access_token: 'token' });
    });
    expect(getUnsentDraft('user-1:client:dream-a')).toBe('Pourquoi cette porte bleue ?');

    await act(async () => {
      await handler?.(null);
    });

    expect(getUnsentDraft('user-1:client:dream-a')).toBe('');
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

    expect(getUnsentDraft('user-1:client:dream-a')).toBe('Pourquoi cette porte bleue ?');
    expect(result.current.user).toBeNull();
    clearUnsentDrafts();
  });

  it('given no host cleanup (Lucid) and auth change to signed out__when onAuthChange fires__then nothing else is cleared', async () => {
    mockIsLucidTrainer = true;
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const handler = mockGetAuthChangeHandler();
    expect(typeof handler).toBe('function');

    await act(async () => {
      await handler?.(null);
    });

    expect(mockClearRemoteDreamStorage).not.toHaveBeenCalled();
    expect(result.current.user).toBeNull();
    expect(result.current.sessionReady).toBe(false);
  });

  it('given a host user scope__when users load, switch, sign out and the provider unmounts__then scopes each before it is published', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });
    let result!: { current: { user: { id: string } | null } };
    // What React state showed when the host was told about each user.
    const scoped: [string | null, string | null][] = [];
    const onUserScope = jest.fn((userId: string | null) => {
      scoped.push([userId, result?.current?.user?.id ?? null]);
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider onUserScope={onUserScope}>{children}</AuthProvider>
    );

    const view = renderHook(() => useAuth(), { wrapper });
    result = view.result;
    await waitFor(() => expect(result.current.user?.id).toBe('user-1'));
    const handler = mockGetAuthChangeHandler();
    await act(async () => {
      await handler?.({ id: 'user-2', email: 'next@example.com', app_metadata: {}, user_metadata: {} }, { access_token: 'token' });
    });
    expect(result.current.user?.id).toBe('user-2');
    await act(async () => {
      await handler?.(null);
    });
    expect(result.current.user).toBeNull();
    view.unmount();

    expect(scoped).toEqual([['user-1', null], ['user-2', 'user-1'], [null, 'user-2'], [null, null]]);
    expect(mockSetDreamMediaScope).not.toHaveBeenCalled();
  });

  it('given no host user scope__when a user loads, signs out and the provider unmounts__then no media scope is set', async () => {
    mockSetCurrentUser({ id: 'user-1', email: 'test@example.com', app_metadata: {}, user_metadata: {} });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result, unmount } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user?.id).toBe('user-1'));
    await act(async () => {
      await mockGetAuthChangeHandler()?.(null);
    });
    expect(result.current.user).toBeNull();
    unmount();

    expect(mockSetDreamMediaScope).not.toHaveBeenCalled();
  });
});
