/** Mock of the capture draft storage. */
import { GUEST_RECORDING_DRAFT_KEY, recordingDraftKey } from '@/apps/dreamer/features/capture/draftStorage/storageSchema';
import type { RecordingDraftReadResult, RecordingDraftScope } from '@/apps/dreamer/core/types';
import { getMockItem, mockStorage, setMockItem } from '@/shared/storage/mockDeviceStore';

export async function getSavedTranscript(scope: RecordingDraftScope): Promise<string> {
  console.log('[MOCK STORAGE] getSavedTranscript called');
  try {
    return await getMockItem(recordingDraftKey(scope)) ?? '';
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to retrieve transcript:', error);
    return '';
  }
}

export async function getRecordingDraft(scope: RecordingDraftScope): Promise<RecordingDraftReadResult> {
  const value = await getMockItem(recordingDraftKey(scope));
  if (value) return { status: 'loaded', value };
  const guestValue = scope === 'guest' ? null : await getMockItem(GUEST_RECORDING_DRAFT_KEY);
  if (!guestValue) return { status: 'absent' };
  // A guest draft follows the account that signs in, as in the real service.
  await setMockItem(recordingDraftKey(scope), guestValue);
  await setMockItem(GUEST_RECORDING_DRAFT_KEY, '');
  return { status: 'loaded', value: guestValue };
}

export async function saveTranscript(transcript: string, scope: RecordingDraftScope): Promise<void> {
  console.log('[MOCK STORAGE] saveTranscript called with:', transcript.slice(0, 50) + '...');
  const key = recordingDraftKey(scope);
  try {
    await setMockItem(key, transcript);
    if (!transcript) delete mockStorage[key];
    console.log('[MOCK STORAGE] Transcript saved');
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to save transcript:', error);
    throw new Error('Failed to save transcript');
  }
}

export async function clearSavedTranscript(scope: RecordingDraftScope): Promise<void> {
  console.log('[MOCK STORAGE] clearSavedTranscript called');
  try {
    delete mockStorage[recordingDraftKey(scope)];
    console.log('[MOCK STORAGE] Transcript cleared');
  } catch (error) {
    console.error('[MOCK STORAGE] Failed to clear transcript:', error);
  }
}
