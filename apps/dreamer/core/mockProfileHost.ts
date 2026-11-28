import type { MockProfileDependencies } from '@/lib/mockAuth';

/**
 * What a mock profile does to Dreamer's data: it preloads or empties the journal and
 * resets the guest counters and quota events. Registered once from the root layout
 * (setMockProfileHost) and only called in mock mode.
 *
 * Static-string requires stay visible to Metro while deferring module evaluation until a
 * mock profile is actually used.
 */
export function loadJournalMockProfile(): MockProfileDependencies {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const journal = require('@/apps/dreamer/features/journal/storage/mock') as typeof import('@/apps/dreamer/features/journal/storage/mock');
  const mockStore = require('@/shared/storage/mockDeviceStore') as typeof import('@/shared/storage/mockDeviceStore');
  const guestDreamCounter = require('@/services/quota/GuestDreamCounter') as typeof import('@/services/quota/GuestDreamCounter');
  const mockQuotaEvents = require('@/services/quota/MockQuotaEventStore') as typeof import('@/services/quota/MockQuotaEventStore');
  const quota = require('@/services/quotaService') as typeof import('@/services/quotaService');
  /* eslint-enable @typescript-eslint/no-require-imports */

  return {
    clearMockDogfoodStorage: mockStore.clearMockDogfoodStorage,
    preloadDreamsNow: journal.preloadDreamsNow,
    resetMockStorage: journal.resetMockStorage,
    setPreloadDreamsEnabled: journal.setPreloadDreamsEnabled,
    resetGuestDreamRecordingCount: guestDreamCounter.resetGuestDreamRecordingCount,
    resetMockQuotaEvents: mockQuotaEvents.resetMockQuotaEvents,
    quotaService: quota.quotaService,
  };
}
