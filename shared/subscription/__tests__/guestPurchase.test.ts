/**
 * Characterisation of the guest purchase records and in-memory hand-offs
 * (`shared/subscription/guestPurchase.ts`), as Dreamer loads them. Device storage is an in-memory
 * AsyncStorage and the settings request goes to the HTTP double; nothing else is replaced.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  asyncStorage,
  fetchJSON,
  network,
  resetSubscriptionBoundaries,
  SETTINGS_URL,
  storedValues,
} from '@/tests/subscription/subscriptionBoundaries';
import {
  carryGuestOnboardingToNextAccount,
  claimGuestPurchaseOutcomeReport,
  clearGuestPurchaseAttempt,
  clearGuestPurchasePending,
  handGuestPurchaseOutcomeToPaywall,
  isSilentAccountAvailable,
  markGuestPurchasePending,
  peekGuestPurchaseOutcome,
  readGuestPurchaseAttempt,
  readGuestPurchasePending,
  readSilentPlusHandover,
  saveGuestPurchaseAttempt,
  setSilentPlusHandover,
  takeGuestOnboardingCarry,
  takeGuestPurchaseOutcome,
} from '@/shared/subscription/guestPurchase';

jest.mock('@/shared/platform/appVariant', () =>
  require('@/tests/subscription/renderSubscriptionAs').appVariantModuleFor('dreamer'));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@/tests/subscription/subscriptionBoundaries').asyncStorageModule);
jest.mock('@/shared/network/http', () => require('@/tests/subscription/subscriptionBoundaries').httpModule);
jest.mock('@/shared/network/supabase', () => require('@/tests/subscription/subscriptionBoundaries').supabaseModule);

const ATTEMPT_KEY = 'noctalia.guest_purchase.attempt';
const PENDING_KEY = 'noctalia.guest_purchase.pending';
const HANDOVER_KEY = 'noctalia.silent_plus.handover';
const NOW = 1_800_000_000_000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

beforeEach(() => {
  resetSubscriptionBoundaries();
  // Module-level state of the guest module, emptied through its own functions.
  takeGuestPurchaseOutcome();
  takeGuestOnboardingCarry();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('storage keys', () => {
  it('stores the attempt, the pending kind and the handover under their exact keys', async () => {
    const attempt = { kind: 'purchase' as const, customerId: 'guest-device', activeBefore: false, startedAt: NOW };
    await saveGuestPurchaseAttempt(attempt);
    await markGuestPurchasePending('restore');
    await setSilentPlusHandover({ sourceUserId: 'silent-1', receipts: ['receipt-1'] });

    expect(Object.fromEntries(storedValues)).toEqual({
      [ATTEMPT_KEY]: '{"kind":"purchase","customerId":"guest-device","activeBefore":false,"startedAt":1800000000000}',
      [PENDING_KEY]: 'restore',
      [HANDOVER_KEY]: '{"sourceUserId":"silent-1","receipts":["receipt-1"]}',
    });
  });

  it('clearing the pending purchase removes both the pending kind and the attempt', async () => {
    storedValues.set(PENDING_KEY, 'purchase');
    storedValues.set(ATTEMPT_KEY, '{}');
    storedValues.set(HANDOVER_KEY, '1');
    await clearGuestPurchasePending();

    expect(asyncStorage.multiRemove).toHaveBeenCalledWith([PENDING_KEY, ATTEMPT_KEY]);
    expect([...storedValues.keys()]).toEqual([HANDOVER_KEY]);
  });

  it('clearing the attempt leaves the pending kind; clearing the handover removes its key', async () => {
    storedValues.set(PENDING_KEY, 'purchase');
    storedValues.set(ATTEMPT_KEY, '{}');
    storedValues.set(HANDOVER_KEY, '1');
    await clearGuestPurchaseAttempt();
    await setSilentPlusHandover(null);

    expect([...storedValues.keys()]).toEqual([PENDING_KEY]);
  });
});

describe('attempt record', () => {
  const valid = { kind: 'restore', customerId: 'guest-device', activeBefore: true, startedAt: NOW };

  it('reads a valid attempt back', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    storedValues.set(ATTEMPT_KEY, JSON.stringify(valid));
    expect(await readGuestPurchaseAttempt()).toEqual(valid);
  });

  it.each([
    ['an unknown kind', { ...valid, kind: 'gift' }],
    ['a customer id that is not a string', { ...valid, customerId: 7 }],
    ['activeBefore that is not a boolean', { ...valid, activeBefore: 'yes' }],
    ['startedAt that is not a number', { ...valid, startedAt: String(NOW) }],
  ])('ignores an attempt with %s', async (_label: string, value: object) => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    storedValues.set(ATTEMPT_KEY, JSON.stringify(value));
    expect(await readGuestPurchaseAttempt()).toBeNull();
  });

  it('ignores malformed JSON and a missing record', async () => {
    expect(await readGuestPurchaseAttempt()).toBeNull();
    storedValues.set(ATTEMPT_KEY, '{not json');
    expect(await readGuestPurchaseAttempt()).toBeNull();
  });

  it('keeps an attempt for exactly seven days, then ignores it without removing it', async () => {
    storedValues.set(ATTEMPT_KEY, JSON.stringify(valid));
    const clock = jest.spyOn(Date, 'now').mockReturnValue(NOW + SEVEN_DAYS_MS);
    expect(await readGuestPurchaseAttempt()).toEqual(valid);
    clock.mockReturnValue(NOW + SEVEN_DAYS_MS + 1);
    expect(await readGuestPurchaseAttempt()).toBeNull();
    expect(storedValues.has(ATTEMPT_KEY)).toBe(true);
  });

  it('lets a failed save reject, so no store operation starts without its record', async () => {
    asyncStorage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(saveGuestPurchaseAttempt({ ...valid, kind: 'purchase' })).rejects.toThrow('disk full');
  });
});

describe('pending record', () => {
  it.each([['purchase', 'purchase'], ['restore', 'restore'], ['other', null], [null, null]] as const)(
    'reads the stored value %s as %s', async (stored: string | null, expected: string | null) => {
      if (stored !== null) storedValues.set(PENDING_KEY, stored);
      expect(await readGuestPurchasePending()).toBe(expected);
    });

  it('swallows a failed write of the pending kind', async () => {
    asyncStorage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(markGuestPurchasePending('purchase')).resolves.toBeUndefined();
  });
});

describe('handover record', () => {
  it("reads the legacy value '1' as a handover with no source and no receipts", async () => {
    storedValues.set(HANDOVER_KEY, '1');
    expect(await readSilentPlusHandover()).toEqual({ sourceUserId: null, receipts: [] });
  });

  it('reads a handover with a destination back', async () => {
    const value = { sourceUserId: 'silent-1', receipts: ['receipt-1'], targetUserId: 'user-1' };
    storedValues.set(HANDOVER_KEY, JSON.stringify(value));
    expect(await readSilentPlusHandover()).toEqual(value);
  });

  it.each([
    ['a numeric source', { sourceUserId: 1, receipts: [] }],
    ['receipts that are not a list', { sourceUserId: null, receipts: 'receipt-1' }],
    ['a receipt that is not a string', { sourceUserId: null, receipts: [1] }],
    ['a numeric destination', { sourceUserId: null, receipts: [], targetUserId: 2 }],
  ])('ignores a handover with %s', async (_label: string, value: object) => {
    storedValues.set(HANDOVER_KEY, JSON.stringify(value));
    expect(await readSilentPlusHandover()).toBeNull();
  });
});

describe('server setting for silent accounts', () => {
  it('asks the project settings endpoint with the public key and an eight-second timeout', async () => {
    network.anonymousUsers = true;
    expect(await isSilentAccountAvailable()).toBe(true);
    expect(fetchJSON).toHaveBeenCalledWith(SETTINGS_URL, { headers: { apikey: 'test-public-key' }, timeoutMs: 8000 });
  });

  it.each([[false], ['unreachable']] as const)('answers false when the server answers %s', async (answer: false | 'unreachable') => {
    network.anonymousUsers = answer;
    expect(await isSilentAccountAvailable()).toBe(false);
  });
});

describe('paywall outcome in memory', () => {
  it('stays readable for 60 seconds, then disappears', () => {
    handGuestPurchaseOutcomeToPaywall('purchase', NOW);
    expect(peekGuestPurchaseOutcome(NOW + 59_999)).toBe('purchase');
    expect(peekGuestPurchaseOutcome(NOW + 60_000)).toBeNull();
    expect(peekGuestPurchaseOutcome(NOW)).toBeNull();
  });

  it('is reported once, and taking it withdraws it', () => {
    handGuestPurchaseOutcomeToPaywall('restore', NOW);
    expect(claimGuestPurchaseOutcomeReport()).toBe(true);
    expect(claimGuestPurchaseOutcomeReport()).toBe(false);
    expect(takeGuestPurchaseOutcome()).toBe('restore');
    expect(peekGuestPurchaseOutcome(NOW)).toBeNull();
    expect(takeGuestPurchaseOutcome()).toBeNull();
  });
});

describe('onboarding carry in memory', () => {
  it('is carried for 60 seconds and used once', () => {
    carryGuestOnboardingToNextAccount(NOW);
    expect(takeGuestOnboardingCarry(NOW + 59_999)).toBe(true);
    expect(takeGuestOnboardingCarry(NOW + 59_999)).toBe(false);
  });

  it('is not carried at 60 seconds', () => {
    carryGuestOnboardingToNextAccount(NOW);
    expect(takeGuestOnboardingCarry(NOW + 60_000)).toBe(false);
  });
});
