import { describe, expect, it } from '@jest/globals';

import {
  preserveVoiceModeAfterFailure,
  type VoiceCaptureFailure,
} from '@/apps/dreamer/features/capture/voiceMode';

describe('recording voice mode', () => {
  const failures: VoiceCaptureFailure[] = [
    'permission_denied',
    'stt_unavailable',
    'language_pack_missing',
    'no_speech',
    'interrupted',
    'start_failed',
  ];

  it.each(failures)('keeps voice UI and preference after %s', (failure: VoiceCaptureFailure) => {
    expect(preserveVoiceModeAfterFailure(failure)).toEqual({
      inputMode: 'voice',
      preferenceToPersist: 'voice',
      fallbackReason: failure,
    });
  });
});
