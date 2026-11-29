import type { MockProfileDependencies } from '@/shared/auth/mockAuth';

/**
 * What a mock profile does to Dreamer's data: it preloads or empties the journal and
 * resets the guest counters and quota events, and a break-ui dataset signs in as the
 * worst-case identity. Registered once from the root layout
 * (setMockProfileHost) and only called in mock mode.
 *
 * Static-string requires stay visible to Metro while deferring module evaluation until a
 * mock profile is actually used.
 */
export function loadJournalMockProfile(): MockProfileDependencies {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const journal = require('@/apps/dreamer/features/journal/storage/mock') as typeof import('@/apps/dreamer/features/journal/storage/mock');
  const mockStore = require('@/shared/storage/mockDeviceStore') as typeof import('@/shared/storage/mockDeviceStore');
  const guestDreamCounter = require('@/apps/dreamer/features/quota/providers/GuestDreamCounter') as typeof import('@/apps/dreamer/features/quota/providers/GuestDreamCounter');
  const mockQuotaEvents = require('@/apps/dreamer/features/quota/providers/MockQuotaEventStore') as typeof import('@/apps/dreamer/features/quota/providers/MockQuotaEventStore');
  const quota = require('@/apps/dreamer/features/quota/service') as typeof import('@/apps/dreamer/features/quota/service');
  const dataset = require('@/apps/dreamer/core/mock-data/mockDataset') as typeof import('@/apps/dreamer/core/mock-data/mockDataset');
  /* eslint-enable @typescript-eslint/no-require-imports */

  return {
    clearMockDogfoodStorage: mockStore.clearMockDogfoodStorage,
    preloadDreamsNow: journal.preloadDreamsNow,
    resetMockStorage: journal.resetMockStorage,
    setPreloadDreamsEnabled: journal.setPreloadDreamsEnabled,
    resetGuestDreamRecordingCount: guestDreamCounter.resetGuestDreamRecordingCount,
    resetMockQuotaEvents: mockQuotaEvents.resetMockQuotaEvents,
    quotaService: quota.quotaService,
    // Dev break-ui datasets sign in as the worst-case identity; read at each sign-in.
    mockIdentity: () => (__DEV__ && dataset.getMockDataset() !== 'demo' ? dataset.WORST_CASE_IDENTITY : null),
  };
}
