import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { forgetGuideReading } from '@/apps/dreamer/features/guides/readingStore';

import { forgetBadgeLedger } from '@/apps/dreamer/features/badges/ledgerStore';
import { forgetCaptureQuestion } from '@/apps/dreamer/features/capture/conversation/questionStore';
import { removeAllForAccount } from '@/apps/dreamer/features/capture/recall/storage';
import { forgetNotificationDreams } from '@/apps/dreamer/core/notifications/dreamInbox';
import { clearRemoteDreamStorage } from '@/apps/dreamer/features/journal/storage';
import { clearSavedTranscript } from '@/apps/dreamer/features/capture/draftStorage';
import { forgetJournalAccountData } from '@/apps/dreamer/features/journal/accountCleanup';

jest.mock('@/apps/dreamer/features/guides/readingStore', () => ({ forgetGuideReading: jest.fn() }));

jest.mock('@/apps/dreamer/features/badges/ledgerStore', () => ({ forgetBadgeLedger: jest.fn() }));

jest.mock('@/apps/dreamer/features/capture/conversation/questionStore', () => ({ forgetCaptureQuestion: jest.fn() }));
jest.mock('@/apps/dreamer/features/capture/recall/storage', () => ({ removeAllForAccount: jest.fn() }));

jest.mock('@/apps/dreamer/core/notifications/dreamInbox', () => ({
  forgetNotificationDreams: jest.fn(),
}));

jest.mock('@/apps/dreamer/features/journal/storage', () => ({
  clearRemoteDreamStorage: jest.fn(),
}));
jest.mock('@/apps/dreamer/features/capture/draftStorage', () => ({
  clearSavedTranscript: jest.fn(),
}));

const mockClearRemoteDreamStorage = jest.mocked(clearRemoteDreamStorage);
const mockClearSavedTranscript = jest.mocked(clearSavedTranscript);
const mockForgetGuideReading = jest.mocked(forgetGuideReading);
const mockForgetBadgeLedger = jest.mocked(forgetBadgeLedger);
const mockForgetNotificationDreams = jest.mocked(forgetNotificationDreams);
const mockForgetCaptureQuestion = jest.mocked(forgetCaptureQuestion);
const mockForgetRecallDrafts = jest.mocked(removeAllForAccount);

describe('forgetJournalAccountData', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('clears the local dream cache, the waiting dictated dreams and every account-scoped draft', async () => {
    const calls: string[] = [];
    // The cache is keyed per account: an unscoped clear leaves the journal on the device.
    mockClearRemoteDreamStorage.mockImplementation(async (scope?: string | null) => {
      calls.push(`clear ${scope}`);
    });
    mockForgetNotificationDreams.mockImplementation(async (scope: string) => {
      calls.push(`forget ${scope}`);
    });
    mockForgetBadgeLedger.mockImplementation(async (id: string) => { calls.push(`badges ${id}`); });
    mockForgetGuideReading.mockImplementation(async (id: string) => { calls.push(`guides ${id}`); });
    mockClearSavedTranscript.mockImplementation(async (scope: string) => { calls.push(`draft ${scope}`); });
    mockForgetCaptureQuestion.mockImplementation(async (scope?: string) => { calls.push(`question ${scope}`); });
    mockForgetRecallDrafts.mockImplementation(async (id: string) => { calls.push(`recall ${id}`); });

    await forgetJournalAccountData('user-1');

    expect(calls).toEqual(['clear user:user-1', 'forget user:user-1', 'badges user-1', 'guides user-1', 'draft user:user-1', 'question user:user-1', 'recall user-1']);
  });

  it('keeps going and never throws when a store fails', async () => {
    mockClearRemoteDreamStorage.mockRejectedValue(new Error('sqlite busy'));
    mockForgetNotificationDreams.mockRejectedValue(new Error('inbox busy'));
    mockForgetBadgeLedger.mockRejectedValue(new Error('badge storage busy'));
    mockForgetGuideReading.mockRejectedValue(new Error('guide storage busy'));
    mockClearSavedTranscript.mockRejectedValue(new Error('draft storage busy'));
    mockForgetCaptureQuestion.mockRejectedValue(new Error('question storage busy'));
    mockForgetRecallDrafts.mockResolvedValue(undefined as never);

    await expect(forgetJournalAccountData('user-1')).resolves.toBeUndefined();

    expect(mockForgetRecallDrafts).toHaveBeenCalledWith('user-1');
  });
});
