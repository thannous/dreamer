/**
 * Characterisation of guest purchase in Lucid, through `SubscriptionProvider` and `useSubscription`:
 * Lucid sells nothing to a guest, so every guest path stays off whatever the server allows.
 * Only the real boundaries are doubled (tests/subscription/subscriptionBoundaries.ts); the guest
 * purchase module itself is real.
 *
 * @jest-environment jsdom
 */
import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  asyncStorage,
  callLog,
  callsTo,
  createSilentAccount,
  fetchJSON,
  FREE,
  network,
  resetSubscriptionBoundaries,
  returnToForeground,
  session,
  settle,
  SIGNED_IN_USER,
  storedValues,
} from '@/tests/subscription/subscriptionBoundaries';
import { renderSubscriptionAs } from '@/tests/subscription/renderSubscriptionAs';
import { takeGuestOnboardingCarry, takeGuestPurchaseOutcome } from '@/shared/subscription/guestPurchase';

jest.mock('@/shared/platform/appVariant', () =>
  require('@/tests/subscription/renderSubscriptionAs').appVariantModuleFor('lucid'));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@/tests/subscription/subscriptionBoundaries').asyncStorageModule);
jest.mock('@/shared/network/http', () => require('@/tests/subscription/subscriptionBoundaries').httpModule);
jest.mock('@/shared/network/supabase', () => require('@/tests/subscription/subscriptionBoundaries').supabaseModule);
jest.mock('@/shared/auth/guestSession', () => require('@/tests/subscription/subscriptionBoundaries').guestSessionModule);
jest.mock('@/shared/auth/auth', () => require('@/tests/subscription/subscriptionBoundaries').authModule);
jest.mock('@/shared/auth/AuthContext', () => require('@/tests/subscription/subscriptionBoundaries').authContextModule);
jest.mock('@/shared/subscription/store', () => require('@/tests/subscription/subscriptionBoundaries').storeModule);
jest.mock('@/shared/subscription/serverSync', () => require('@/tests/subscription/subscriptionBoundaries').serverSyncModule);
jest.mock('react-native', () => require('@/tests/subscription/subscriptionBoundaries').reactNativeModule());

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const ATTEMPT_KEY = 'noctalia.guest_purchase.attempt';
const PENDING_KEY = 'noctalia.guest_purchase.pending';
const HANDOVER_KEY = 'noctalia.silent_plus.handover';

async function renderLucid(hook?: { loadPackages: boolean }) {
  const rendered = renderSubscriptionAs('lucid', { hook });
  await waitFor(() => expect(rendered.result.current.loading).toBe(false));
  await act(settle);
  return rendered;
}

beforeEach(() => {
  resetSubscriptionBoundaries();
  // The guest module keeps the paywall outcome and the onboarding carry in memory.
  takeGuestPurchaseOutcome();
  takeGuestOnboardingCarry();
});

describe('Lucid, guest', () => {
  it('keeps requiring sign-in when the server allows anonymous users, and never asks the server', async () => {
    network.anonymousUsers = true;
    const { result } = await renderLucid({ loadPackages: true });

    expect(result.current.packages).toHaveLength(1);
    expect(result.current.requiresAuth).toBe(true);
    expect(fetchJSON).not.toHaveBeenCalled();
  });

  it('does not initialise the store when no screen asks for packages', async () => {
    const { result } = await renderLucid();

    expect(result.current.requiresAuth).toBe(true);
    expect(callLog).toEqual([]);
  });

  it('rejects purchase, restore and refresh as auth_required without a store call or an account', async () => {
    const { result } = await renderLucid({ loadPackages: true });
    callLog.length = 0;

    await act(async () => {
      await expect(result.current.purchase('monthly')).rejects.toThrow('auth_required');
      await expect(result.current.restore()).rejects.toThrow('auth_required');
      await expect(result.current.refreshSubscription()).rejects.toThrow('auth_required');
    });

    expect(callLog).toEqual([]);
    expect(createSilentAccount).not.toHaveBeenCalled();
  });

  it('writes no guest record, whatever the guest tries', async () => {
    const { result } = await renderLucid({ loadPackages: true });
    await act(async () => {
      await result.current.purchase('monthly').catch(() => {});
      await result.current.restore().catch(() => {});
      returnToForeground();
      await settle();
    });

    expect(storedValues.size).toBe(0);
    expect(asyncStorage.setItem).not.toHaveBeenCalled();
    expect(asyncStorage.removeItem).not.toHaveBeenCalled();
    expect(asyncStorage.multiRemove).not.toHaveBeenCalled();
  });

  it('makes no network or store call when the app returns to the foreground', async () => {
    await renderLucid();

    await act(async () => {
      returnToForeground();
      await settle();
    });

    expect(callLog).toEqual([]);
  });
});

describe('Lucid, signed in', () => {
  it('ignores guest records left on the device: no purchase sync, plain store status, records and images untouched', async () => {
    session.user = SIGNED_IN_USER;
    const records = {
      [HANDOVER_KEY]: JSON.stringify({ sourceUserId: 'silent-1', receipts: ['receipt-1'] }),
      [PENDING_KEY]: 'purchase',
      [ATTEMPT_KEY]: JSON.stringify({ kind: 'purchase', customerId: 'guest-device', activeBefore: false, startedAt: Date.now() }),
      // A retry of the image adoption Dreamer would resume for this account.
      'guest-images-adopted.user-1': 'pending',
    };
    Object.entries(records).forEach(([key, value]) => storedValues.set(key, value));

    const { result } = await renderLucid();

    expect(callsTo('store.syncSubscriptionPurchases', 'server.sync purchase', 'server.sync restore')).toEqual([]);
    expect(result.current.status).toEqual(FREE);
    expect(result.current.activationPending).toBe(false);
    expect(Object.fromEntries(storedValues)).toEqual(records);
    expect(callsTo('storage.')).toEqual([]);
    expect(callsTo('http POST /auth/adopt-guest-images')).toEqual([]);
  });
});
