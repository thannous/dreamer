import { clearAccountCreatedOnDeviceForQa } from '@/shared/auth/deviceFingerprint';
import { getDefaultOnboardingState } from '@/apps/dreamer/features/onboarding/state';
import { invalidateGuestSession } from '@/shared/auth/guestSession';
import { resetGuestAnalysisQuotaForQa } from '@/apps/dreamer/features/quota/providers/GuestAnalysisCounter';
import { resetGuestDreamRecordingCount } from '@/apps/dreamer/features/quota/providers/GuestDreamCounter';
import { forgetCaptureQuestion } from '@/apps/dreamer/features/capture/conversation/questionStore';
import { clearSavedTranscript } from '@/apps/dreamer/features/capture/draftStorage';
import { getSavedDreams } from '@/apps/dreamer/features/journal/storage';
import { saveOnboardingStateSnapshot } from '@/shared/storage/preferences';
import { requireReadableDreams } from '@/apps/dreamer/features/journal/storage/storageRead';

export class GuestQaLocalStateError extends Error {
  readonly code = 'QA_LOCAL_DREAMS_PENDING';

  constructor(readonly pendingDreamCount: number) {
    super('Local guest dreams must be synchronized before starting QA.');
    this.name = 'GuestQaLocalStateError';
  }
}

export async function assertGuestQaLocalStateReady(): Promise<void> {
  const localDreams = requireReadableDreams(await getSavedDreams());
  if (localDreams.length > 0) {
    throw new GuestQaLocalStateError(localDreams.length);
  }
}

export async function prepareGuestQaLocalState(): Promise<void> {
  await assertGuestQaLocalStateReady();
  await Promise.all([
    clearAccountCreatedOnDeviceForQa(),
    resetGuestAnalysisQuotaForQa(),
    resetGuestDreamRecordingCount(),
    clearSavedTranscript('guest'),
    forgetCaptureQuestion('guest'),
    saveOnboardingStateSnapshot('guest', JSON.stringify(getDefaultOnboardingState())),
    invalidateGuestSession(),
  ]);
}
