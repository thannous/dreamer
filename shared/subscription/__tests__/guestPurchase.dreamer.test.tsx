/**
 * Characterisation of guest purchase in Dreamer, through `SubscriptionProvider` and `useSubscription`:
 * a guest pays on the store's anonymous customer, then the app makes a silent account. These tests
 * pin today's behaviour (storage records, call order, account creation, handover, retries, image
 * adoption) so that a change of where this code lives can be shown not to move it; they are not a
 * judgement of it. Only the real boundaries are doubled (tests/subscription/subscriptionBoundaries.ts);
 * the guest purchase module and the image adoption module are real.
 *
 * @jest-environment jsdom
 */
import { act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { User } from '@supabase/supabase-js';

import {
  callLog,
  callsTo,
  createSilentAccount,
  FREE,
  network,
  PLUS,
  resetSubscriptionBoundaries,
  returnToForeground,
  serverAnswer,
  session,
  settle,
  SIGNED_IN_USER,
  SILENT_USER,
  storedValues,
  storeAnswers,
} from '@/tests/subscription/subscriptionBoundaries';
import { renderSubscriptionAs } from '@/tests/subscription/renderSubscriptionAs';
import {
  peekGuestPurchaseOutcome,
  takeGuestOnboardingCarry,
  takeGuestPurchaseOutcome,
} from '@/shared/subscription/guestPurchase';

jest.mock('@/shared/platform/appVariant', () =>
  require('@/tests/subscription/renderSubscriptionAs').appVariantModuleFor('dreamer'));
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
const SETTINGS = 'http GET /auth/v1/settings';
const DAY_MS = 24 * 60 * 60 * 1000;

const attemptJson = (attempt: { kind: string; customerId?: string; activeBefore?: boolean; startedAt?: number }) =>
  JSON.stringify({ customerId: 'guest-device', activeBefore: false, startedAt: Date.now(), ...attempt });

async function renderDreamer(hook?: { loadPackages: boolean }) {
  const rendered = renderSubscriptionAs('dreamer', { hook });
  await waitFor(() => expect(rendered.result.current.loading).toBe(false));
  await act(settle);
  return rendered;
}

/** The paywall a guest opens: packages requested, the server allows anonymous users. */
async function renderGuestPaywall() {
  network.anonymousUsers = true;
  const rendered = await renderDreamer({ loadPackages: true });
  expect(rendered.result.current.requiresAuth).toBe(false);
  callLog.length = 0;
  return rendered;
}

beforeEach(() => {
  resetSubscriptionBoundaries();
  // The guest module keeps the paywall outcome and the onboarding carry in memory, per module
  // instance: they are emptied through its own functions before each test.
  takeGuestPurchaseOutcome();
  takeGuestOnboardingCarry();
  // The convergence log line is printed unconditionally.
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Dreamer, guest purchase', () => {
  it('saves the attempt, pays on the anonymous customer, marks it pending, then creates the silent account, in that order', async () => {
    const { result } = await renderGuestPaywall();
    const startedAt = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(startedAt);
    let outcome: unknown;
    try {
      await act(async () => {
        outcome = await result.current.purchase('monthly');
      });
    } finally {
      clock.mockRestore();
    }

    expect(callLog).toEqual([
      'store.initializeSubscription null',
      'store.getGuestStoreCustomerId',
      'store.refreshSubscriptionStatus',
      SETTINGS,
      `storage.setItem ${ATTEMPT_KEY} {"kind":"purchase","customerId":"guest-device","activeBefore":false,"startedAt":${startedAt}}`,
      'store.purchaseSubscriptionPackage monthly {"allowAnonymous":true}',
      `storage.setItem ${PENDING_KEY} purchase`,
      'auth.createSilentAccount',
    ]);
    expect(outcome).toEqual({ ...PLUS, serverConfirmed: false, storeActive: true });
    expect(result.current.activationPending).toBe(true);
    expect(peekGuestPurchaseOutcome()).toBe('purchase');
    expect(takeGuestOnboardingCarry()).toBe(true);
  });

  it('creates the silent account as a restore when a guest restore finds an active receipt', async () => {
    const { result } = await renderGuestPaywall();
    await act(async () => {
      await result.current.restore();
    });

    expect(callsTo('store.restoreSubscriptionPurchases', `storage.setItem ${PENDING_KEY}`, 'auth.')).toEqual([
      'store.restoreSubscriptionPurchases {"allowAnonymous":true}',
      `storage.setItem ${PENDING_KEY} restore`,
      'auth.createSilentAccount',
    ]);
    expect(JSON.parse(storedValues.get(ATTEMPT_KEY) ?? 'null')).toMatchObject({ kind: 'restore', customerId: 'guest-device' });
    expect(peekGuestPurchaseOutcome()).toBe('restore');
  });

  it('clears the attempt when the guest cancels a restore', async () => {
    storeAnswers.restore = async () => {
      throw Object.assign(new Error('Purchase was cancelled'), { userCancelled: true });
    };
    const { result } = await renderGuestPaywall();
    await act(async () => {
      await expect(result.current.restore()).rejects.toThrow('Purchase was cancelled');
    });

    expect(callsTo('storage.')).toEqual([
      expect.stringMatching(new RegExp(`^storage\\.setItem ${ATTEMPT_KEY} \\{"kind":"restore"`)),
      `storage.removeItem ${ATTEMPT_KEY}`,
    ]);
    expect(storedValues.size).toBe(0);
    expect(createSilentAccount).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
  });

  it('clears the attempt when a guest restore finds nothing, and creates no account', async () => {
    storeAnswers.restore = async () => FREE;
    const { result } = await renderGuestPaywall();
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.restore();
    });

    expect(outcome).toEqual({ ...FREE, serverConfirmed: true, storeActive: false });
    expect(callsTo('storage.').at(-1)).toBe(`storage.removeItem ${ATTEMPT_KEY}`);
    expect(storedValues.size).toBe(0);
    expect(createSilentAccount).not.toHaveBeenCalled();
  });

  it('keeps the attempt when the store reports a guest purchase as inactive', async () => {
    storeAnswers.purchase = async () => FREE;
    const { result } = await renderGuestPaywall();
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.purchase('monthly');
    });

    expect(outcome).toEqual({ ...FREE, serverConfirmed: true, storeActive: false });
    expect(callsTo('storage.')).toEqual([expect.stringMatching(new RegExp(`^storage\\.setItem ${ATTEMPT_KEY} `))]);
    expect(JSON.parse(storedValues.get(ATTEMPT_KEY) ?? 'null')).toMatchObject({ kind: 'purchase' });
    expect(createSilentAccount).not.toHaveBeenCalled();
  });

  it('withdraws the paywall outcome but keeps the onboarding carry when the account cannot be created', async () => {
    createSilentAccount.mockImplementation(async () => {
      throw new Error('anonymous sign-in failed');
    });
    const { result } = await renderGuestPaywall();
    await act(async () => {
      await expect(result.current.purchase('monthly')).rejects.toThrow('silent_account_failed');
    });

    expect(peekGuestPurchaseOutcome()).toBeNull();
    expect(takeGuestOnboardingCarry()).toBe(true);
    expect(result.current.error?.message).toBe('subscription.error.account_setup');
    expect(result.current.activationPending).toBe(true);
    expect(storedValues.get(PENDING_KEY)).toBe('purchase');
  });
});

describe('Dreamer, guest purchase resumed at launch', () => {
  it('creates the account quietly for a pending purchase, without handing the outcome to the paywall', async () => {
    storedValues.set(PENDING_KEY, 'purchase');
    storeAnswers.refresh = async () => PLUS;
    const { result } = await renderDreamer();

    expect(callLog).toEqual([
      SETTINGS,
      'store.initializeSubscription null',
      'store.initializeSubscription null',
      'store.getGuestStoreCustomerId',
      'store.refreshSubscriptionStatus',
      `storage.setItem ${PENDING_KEY} purchase`,
      'auth.createSilentAccount',
    ]);
    expect(result.current.activationPending).toBe(true);
    expect(peekGuestPurchaseOutcome()).toBeNull();
    expect(takeGuestOnboardingCarry()).toBe(true);
  });

  it('ignores an attempt older than its seven-day expiry', async () => {
    storedValues.set(ATTEMPT_KEY, attemptJson({ kind: 'purchase', startedAt: Date.now() - 7 * DAY_MS - 1000 }));
    storeAnswers.refresh = async () => PLUS;
    await renderDreamer();

    expect(callLog).toEqual([]);
    expect(createSilentAccount).not.toHaveBeenCalled();
  });

  it('clears both records when the attempt belongs to another store customer', async () => {
    storedValues.set(PENDING_KEY, 'purchase');
    storedValues.set(ATTEMPT_KEY, attemptJson({ kind: 'purchase', customerId: 'another-device' }));
    storeAnswers.refresh = async () => PLUS;
    const { result } = await renderDreamer();

    expect(callLog).toEqual([
      SETTINGS,
      'store.initializeSubscription null',
      'store.initializeSubscription null',
      'store.getGuestStoreCustomerId',
      `storage.multiRemove ${PENDING_KEY},${ATTEMPT_KEY}`,
    ]);
    expect(storedValues.size).toBe(0);
    expect(createSilentAccount).not.toHaveBeenCalled();
    expect(result.current.activationPending).toBe(false);
  });

  it.each([
    [true, 'creates no account and keeps the attempt'],
    [false, 'creates the account quietly'],
  ] as const)('with an attempt only (no pending record) whose customer was active before = %s: %s', async (activeBefore: boolean) => {
    const attempt = attemptJson({ kind: 'purchase', activeBefore });
    storedValues.set(ATTEMPT_KEY, attempt);
    storeAnswers.refresh = async () => PLUS;
    const { result } = await renderDreamer();

    if (activeBefore) {
      expect(createSilentAccount).not.toHaveBeenCalled();
      expect(storedValues.get(ATTEMPT_KEY)).toBe(attempt);
      expect(storedValues.has(PENDING_KEY)).toBe(false);
      expect(result.current.activationPending).toBe(false);
    } else {
      expect(callsTo('storage.', 'auth.')).toEqual([`storage.setItem ${PENDING_KEY} purchase`, 'auth.createSilentAccount']);
      expect(peekGuestPurchaseOutcome()).toBeNull();
    }
  });
});

describe('Dreamer, silent account signed in after a guest purchase', () => {
  it('confirms the pending purchase with the server as a purchase, then clears both guest records', async () => {
    session.user = SILENT_USER;
    storedValues.set(PENDING_KEY, 'purchase');
    storedValues.set(ATTEMPT_KEY, attemptJson({ kind: 'purchase' }));
    storeAnswers.initialize = async () => PLUS;
    const { result } = await renderDreamer();

    expect(callsTo('store.', 'server.sync', 'storage.multiRemove', 'storage.removeItem noctalia')).toEqual([
      'store.initializeSubscription silent-1',
      'server.sync purchase',
      `storage.multiRemove ${PENDING_KEY},${ATTEMPT_KEY}`,
    ]);
    expect(storedValues.has(PENDING_KEY) || storedValues.has(ATTEMPT_KEY)).toBe(false);
    expect(result.current.status).toMatchObject(PLUS);
    expect(result.current.activationPending).toBe(false);
  });

  it('asks the store to sync first when the pending purchase is not visible on the account yet', async () => {
    session.user = SILENT_USER;
    storedValues.set(PENDING_KEY, 'purchase');
    storeAnswers.initialize = async () => FREE;
    storeAnswers.refresh = async () => PLUS;
    await renderDreamer();

    expect(callsTo('store.', 'server.sync')).toEqual([
      'store.initializeSubscription silent-1',
      'store.syncSubscriptionPurchases',
      'store.refreshSubscriptionStatus',
      'server.sync purchase',
    ]);
  });
});

describe('Dreamer, Plus handover from a silent account', () => {
  const handover = (value: object) => JSON.stringify(value);

  it('takes over a legacy handover once a new receipt arrives, then confirms the restore with the server', async () => {
    session.user = SIGNED_IN_USER;
    storedValues.set(HANDOVER_KEY, '1');
    storeAnswers.initialize = async () => FREE;
    storeAnswers.refresh = async () => ({ ...PLUS, deviceStoreReceipts: ['receipt-new'] });
    const { result } = await renderDreamer();

    expect(callsTo(`storage.setItem ${HANDOVER_KEY}`, `storage.removeItem ${HANDOVER_KEY}`, 'store.syncSubscriptionPurchases', 'server.sync')).toEqual([
      `storage.setItem ${HANDOVER_KEY} {"sourceUserId":null,"receipts":[],"targetUserId":"user-1"}`,
      'store.syncSubscriptionPurchases',
      `storage.removeItem ${HANDOVER_KEY}`,
      'server.sync restore',
    ]);
    expect(storedValues.has(HANDOVER_KEY)).toBe(false);
    expect(result.current.status).toMatchObject(PLUS);
  });

  it('keeps a legacy handover, now aimed at this account, when the account already had Plus', async () => {
    session.user = SIGNED_IN_USER;
    storedValues.set(HANDOVER_KEY, '1');
    storeAnswers.initialize = async () => ({ ...PLUS, deviceStoreReceipts: ['receipt-old'] });
    storeAnswers.refresh = async () => ({ ...PLUS, deviceStoreReceipts: ['receipt-old'] });
    await renderDreamer();

    expect(callsTo('store.syncSubscriptionPurchases', 'server.sync restore')).toEqual(['store.syncSubscriptionPurchases']);
    expect(storedValues.get(HANDOVER_KEY)).toBe('{"sourceUserId":null,"receipts":[],"targetUserId":"user-1"}');
  });

  it('ignores a handover aimed at another account', async () => {
    session.user = SIGNED_IN_USER;
    const value = handover({ sourceUserId: 'silent-1', receipts: ['receipt-1'], targetUserId: 'user-2' });
    storedValues.set(HANDOVER_KEY, value);
    const { result } = await renderDreamer();

    expect(callsTo('store.syncSubscriptionPurchases', `storage.setItem ${HANDOVER_KEY}`, `storage.removeItem ${HANDOVER_KEY}`)).toEqual([]);
    expect(storedValues.get(HANDOVER_KEY)).toBe(value);
    expect(result.current.status).toEqual(FREE);
  });

  it('clears the handover without a purchase sync when a login was linked to the silent account in place', async () => {
    session.user = SIGNED_IN_USER;
    storedValues.set(HANDOVER_KEY, handover({ sourceUserId: 'user-1', receipts: ['receipt-1'] }));
    await renderDreamer();

    expect(callsTo(`storage.removeItem ${HANDOVER_KEY}`)).toHaveLength(1);
    expect(callsTo('store.syncSubscriptionPurchases', 'server.sync purchase', 'server.sync restore')).toEqual([]);
    expect(storedValues.has(HANDOVER_KEY)).toBe(false);
  });

  it('clears the handover when the silent account drops to Free', async () => {
    session.user = SILENT_USER;
    storedValues.set(HANDOVER_KEY, handover({ sourceUserId: 'silent-1', receipts: ['receipt-1'] }));
    storeAnswers.initialize = async () => FREE;
    await renderDreamer();

    expect(callsTo(`storage.removeItem ${HANDOVER_KEY}`)).toHaveLength(1);
    expect(storedValues.has(HANDOVER_KEY)).toBe(false);
  });

  const silentPlusUser = { ...SILENT_USER, app_metadata: { tier: 'plus', subscription_version: 1 } } as unknown as User;
  const serverConfirmsPlus = () => {
    serverAnswer.respond = async () => ({ ok: true, tier: 'plus', isActive: true, version: 1, changed: false });
  };

  it('leaves the handover untouched when the silent account has Plus but no device receipts', async () => {
    session.user = silentPlusUser;
    serverConfirmsPlus();
    const value = handover({ sourceUserId: 'silent-1', receipts: ['receipt-1'] });
    storedValues.set(HANDOVER_KEY, value);
    storeAnswers.initialize = async () => PLUS;
    const { result } = await renderDreamer();

    expect(result.current.status).toEqual(PLUS);
    expect(callsTo(`storage.setItem ${HANDOVER_KEY}`, `storage.removeItem ${HANDOVER_KEY}`)).toEqual([]);
    expect(storedValues.get(HANDOVER_KEY)).toBe(value);
  });

  it('records the handover from a silent account with Plus and device receipts', async () => {
    session.user = silentPlusUser;
    serverConfirmsPlus();
    storeAnswers.initialize = async () => ({ ...PLUS, deviceStoreReceipts: ['receipt-9'] });
    await renderDreamer();

    expect(storedValues.get(HANDOVER_KEY)).toBe('{"sourceUserId":"silent-1","receipts":["receipt-9"]}');
  });
});

describe('Dreamer, guest retry schedule', () => {
  it('asks the server again on the activation schedule and resumes quietly once it allows the account', async () => {
    jest.useFakeTimers();
    storedValues.set(PENDING_KEY, 'purchase');
    storeAnswers.refresh = async () => PLUS;
    network.anonymousUsers = false;
    const { result } = renderSubscriptionAs('dreamer');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });

    // At launch the server says no: the purchase shows as pending, nothing is resumed.
    expect(result.current.loading).toBe(false);
    expect(result.current.activationPending).toBe(true);
    expect(callLog).toEqual([SETTINGS, 'store.initializeSubscription null']);
    callLog.length = 0;

    await act(async () => {
      await jest.advanceTimersByTimeAsync(4_999);
    });
    expect(callLog).toEqual([]);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });
    // Still no: nothing but the question runs.
    expect(callLog).toEqual([SETTINGS]);
    callLog.length = 0;

    network.anonymousUsers = true;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(14_999);
    });
    expect(callLog).toEqual([]);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });
    expect(callLog).toEqual([
      SETTINGS,
      'store.initializeSubscription null',
      'store.getGuestStoreCustomerId',
      'store.refreshSubscriptionStatus',
      `storage.setItem ${PENDING_KEY} purchase`,
      'auth.createSilentAccount',
    ]);
    expect(peekGuestPurchaseOutcome()).toBeNull();
  });
});

describe('Dreamer, guest-image adoption', () => {
  const ADOPT = 'http POST /auth/adopt-guest-images';

  it('adopts the guest images of a silent account on mount, and retries a failed adoption on foreground', async () => {
    session.user = SILENT_USER;
    network.adoptionFails = true;
    await renderDreamer();

    expect(callsTo('storage.setItem guest-images-adopted', ADOPT)).toEqual([
      'storage.setItem guest-images-adopted.silent-1 pending',
      ADOPT,
    ]);

    network.adoptionFails = false;
    await act(async () => {
      returnToForeground();
      await settle();
    });
    expect(callsTo(ADOPT)).toHaveLength(2);
    expect(storedValues.get('guest-images-adopted.silent-1')).toBe('1');
  });

  it('passes the account as not silent: a signed-in account with no retry saved adopts nothing', async () => {
    session.user = SIGNED_IN_USER;
    await renderDreamer();
    await act(async () => {
      returnToForeground();
      await settle();
    });

    expect(callsTo('storage.setItem guest-images-adopted', ADOPT)).toEqual([]);
  });

  it('adopts nothing with the mock store', async () => {
    storeAnswers.mockService = true;
    session.user = SILENT_USER;
    await renderDreamer();
    await act(async () => {
      returnToForeground();
      await settle();
    });

    expect(callsTo('storage.setItem guest-images-adopted', ADOPT)).toEqual([]);
  });
});

describe('Dreamer, provider stability', () => {
  it.each([
    ['a guest on the paywall', null, { loadPackages: true }],
    ['a signed-in account', SIGNED_IN_USER, undefined],
  ] as const)('does not run the initialisation again when %s rerenders with the same props', async (_label: string, user: User | null, hook?: { loadPackages: boolean }) => {
    session.user = user;
    const { rerender } = await renderDreamer(hook);
    const before = [...callLog];
    expect(callsTo('store.initializeSubscription')).toHaveLength(1);

    rerender();
    await act(settle);
    rerender();
    await act(settle);

    expect(callLog).toEqual(before);
  });
});
