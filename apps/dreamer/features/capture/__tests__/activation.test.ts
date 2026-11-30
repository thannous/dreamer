import {
  getRecordingActivationPromptState,
  resolveRememberedCaptureSource,
} from '@/apps/dreamer/features/capture/activation';

const baseInput = {
  recordingOnboardingLoaded: true,
  inputModePreferenceLoaded: true,
  isInitialRecordingState: true,
  recordingOnboardingDismissed: false,
  rememberedDreamPromptLoaded: true,
  rememberedDreamPromptDismissed: false,
  captureIntent: 'fresh' as const,
};

describe('getRecordingActivationPromptState', () => {
  it('shows the remembered dream prompt before the technical onboarding tour', () => {
    expect(getRecordingActivationPromptState(baseInput)).toEqual({
      showRememberedDreamPrompt: true,
      showRecordingOnboardingTour: false,
    });
  });

  it('does not show the remembered dream prompt after onboarding already completed capture setup', () => {
    expect(
      getRecordingActivationPromptState({
        ...baseInput,
        recordingOnboardingDismissed: true,
      })
    ).toEqual({
      showRememberedDreamPrompt: false,
      showRecordingOnboardingTour: false,
    });
  });

  it('waits for onboarding state before showing the remembered dream prompt', () => {
    expect(
      getRecordingActivationPromptState({
        ...baseInput,
        recordingOnboardingLoaded: false,
      })
    ).toEqual({
      showRememberedDreamPrompt: false,
      showRecordingOnboardingTour: false,
    });
  });

  it('does not reopen the retired hamburger capture tour after the remembered dream prompt', () => {
    expect(
      getRecordingActivationPromptState({
        ...baseInput,
        rememberedDreamPromptDismissed: true,
      })
    ).toEqual({
      showRememberedDreamPrompt: false,
      showRecordingOnboardingTour: false,
    });
  });

  // The prompt is still pending here (not dismissed): only the intent keeps it away.
  it('keeps capture focused after the user starts a remembered dream', () => {
    expect(
      getRecordingActivationPromptState({
        ...baseInput,
        captureIntent: 'remembered',
      })
    ).toEqual({
      showRememberedDreamPrompt: false,
      showRecordingOnboardingTour: false,
    });
  });

  it('does not show first-run prompts after the first dream flow has moved on', () => {
    expect(
      getRecordingActivationPromptState({
        ...baseInput,
        isInitialRecordingState: false,
      })
    ).toEqual({
      showRememberedDreamPrompt: false,
      showRecordingOnboardingTour: false,
    });
  });
});

describe('resolveRememberedCaptureSource', () => {
  it('defaults remembered route captures to journal instead of onboarding', () => {
    expect(resolveRememberedCaptureSource(undefined)).toBe('journal');
    expect(resolveRememberedCaptureSource('')).toBe('journal');
    expect(resolveRememberedCaptureSource('unknown')).toBe('journal');
  });

  it('accepts explicit profile, onboarding and Lucid Trainer sources', () => {
    expect(resolveRememberedCaptureSource('profile')).toBe('profile');
    expect(resolveRememberedCaptureSource('onboarding')).toBe('onboarding');
    expect(resolveRememberedCaptureSource('lucid_trainer')).toBe('lucid_trainer');
    expect(resolveRememberedCaptureSource(['profile'])).toBe('profile');
  });
});
