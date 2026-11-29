import { forgetGuideReading } from '@/apps/dreamer/features/guides/readingStore';
import { forgetBadgeLedger } from '@/apps/dreamer/features/badges/ledgerStore';
import { forgetCaptureQuestion } from '@/apps/dreamer/features/capture/conversation/questionStore';
import { toAccountScope } from '@/shared/auth/accountScope';
import { notificationDreamScope } from '@/apps/dreamer/core/notifications/dreamCapture';
import { forgetNotificationDreams } from '@/apps/dreamer/core/notifications/dreamInbox';
import { removeAllForAccount as forgetDreamRecallDrafts } from '@/apps/dreamer/features/capture/recall/storage';
import { clearRemoteDreamStorage } from '@/apps/dreamer/features/journal/storage';
import { clearSavedTranscript } from '@/apps/dreamer/features/capture/draftStorage';

/**
 * What the Journal keeps on the device for one account: cached dreams, dreams dictated
 * from a reminder that were still waiting, badges, guide readings and capture drafts.
 * Dreamer passes this to finalizeAccountDeletion. Every step is best-effort and never
 * throws: the caches are keyed per account and unreachable once the session is gone.
 */
export async function forgetJournalAccountData(deletedUserId: string): Promise<void> {
  try {
    // The cache, its checkpoint and the unsent queue are keyed per account:
    // without the scope only the legacy unscoped keys would be cleared.
    await clearRemoteDreamStorage(toAccountScope(deletedUserId));
  } catch {
    // Best-effort: the remote cache is keyed per user and becomes unreachable
    // once the session is gone.
  }
  try {
    // Auth may already be invalidated by the server-side deletion. Use the
    // identity captured by the caller before it submitted the request.
    await forgetNotificationDreams(notificationDreamScope(deletedUserId));
  } catch {
    // Best-effort: a waiting reply stays tied to the deleted account and is
    // never imported into another journal.
  }
  try {
    await forgetBadgeLedger(deletedUserId);
  } catch {
    // Account-scoped cache remains unreachable after sign-out; never transferred to a guest.
  }
  try {
    await forgetGuideReading(deletedUserId);
  } catch {
    // Like the other caches, this remains scoped to the deleted account.
  }
  try {
    // The unsaved capture draft holds the whole dream and the questions asked about it.
    await clearSavedTranscript(toAccountScope(deletedUserId));
  } catch {
    // Like the other caches, this remains scoped to the deleted account.
  }
  try {
    // The last capture question can quote the dream it was asked about.
    await forgetCaptureQuestion(toAccountScope(deletedUserId));
  } catch {
    // Like the other caches, this remains scoped to the deleted account.
  }
  try {
    // Each recall draft keeps a dream's transcript with its questions and answers.
    await forgetDreamRecallDrafts(deletedUserId);
  } catch {
    // Like the other caches, this remains scoped to the deleted account.
  }
}
