/* @jest-environment jsdom */

import React from 'react';
import { Platform } from 'react-native';
import { takeLucidMorningConfirmation } from '@/apps/lucid/core/lib/morningCapture';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockAlert = jest.fn();
const mockAddExperiment = jest.fn().mockResolvedValue(undefined);
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockCanGoBack = jest.fn().mockReturnValue(false);
const mockPush = jest.fn();
const mockGetVoiceNote = jest.fn();
const mockLinkVoiceNote = jest.fn();
const mockMicrophone = {
  getRecordingPermissionsAsync: jest.fn(),
  requestRecordingPermissionsAsync: jest.fn(),
  useAudioRecorder: jest.fn(),
};

let mockVoiceNoteId: string | string[] | undefined;

const mockState = {
  progress: [] as {
    technique: 'mild' | 'ssild' | 'wbtb';
    practiceDates: string[];
    updatedAt: number;
  }[],
  preferences: { timeZone: 'UTC', audioCuesEnabled: false },
  onboarding: { audioSafetyAccepted: false },
};

jest.mock('react-native', () => {
  const React = require('react');
  const native = jest.requireActual('@/tests/react-native-stub');
  return {
    ...native,
    Alert: { alert: (...args: unknown[]) => mockAlert(...args) },
    Pressable: ({
      accessibilityLabel,
      accessibilityRole,
      accessibilityState,
      children,
      disabled,
      onPress,
      testID,
    }: {
      accessibilityLabel?: string;
      accessibilityRole?: string;
      accessibilityState?: { checked?: boolean; selected?: boolean };
      children?: React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
      disabled?: boolean;
      onPress?: () => void;
      testID?: string;
    }) => React.createElement(
      'button',
      {
        'aria-checked': accessibilityState?.checked,
        'aria-label': accessibilityLabel,
        'aria-pressed': accessibilityState?.selected,
        'data-testid': testID,
        disabled,
        onClick: onPress,
        role: accessibilityRole,
      },
      typeof children === 'function' ? children({ pressed: false }) : children
    ),
    TextInput: ({
      accessibilityLabel,
      onChangeText,
      testID,
      value,
    }: {
      accessibilityLabel?: string;
      onChangeText?: (value: string) => void;
      testID?: string;
      value?: string;
    }) =>
      React.createElement('input', {
        'aria-label': accessibilityLabel,
        'data-testid': testID,
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChangeText?.(event.target.value),
        value,
      }),
  };
});

jest.mock('@expo/vector-icons/Ionicons', () => ({ __esModule: true, default: () => null,
}));

jest.mock('expo-router', () => ({
  router: {
    back: mockBack,
    canGoBack: mockCanGoBack,
    replace: mockReplace,
    push: (...args: unknown[]) => mockPush(...args),
  },
  useLocalSearchParams: () => ({ voiceNoteId: mockVoiceNoteId }),
}));

jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn().mockResolvedValue(undefined),
  NotificationFeedbackType: { Success: 'success' },
}));

jest.mock('expo-audio', () => ({
  AudioModule: {
    getRecordingPermissionsAsync: (...args: unknown[]) => mockMicrophone.getRecordingPermissionsAsync(...args),
    requestRecordingPermissionsAsync: (...args: unknown[]) =>
      mockMicrophone.requestRecordingPermissionsAsync(...args),
  },
  useAudioRecorder: (...args: unknown[]) => mockMicrophone.useAudioRecorder(...args),
}));

jest.mock('@/apps/lucid/features/morning-voice/storage', () => ({
  getLucidMorningVoiceNote: (...args: unknown[]) => mockGetVoiceNote(...args),
  linkStoredLucidMorningVoiceNoteToExperiment: (...args: unknown[]) => mockLinkVoiceNote(...args),
}));

const mockDraftValues = new Map<string, string>();
jest.mock('@/shared/storage/keyValueStorage', () => ({
  ...jest.requireActual('@/shared/storage/keyValueStorage'),
  getKeyValueStorage: () => ({
    getItem: async (key: string) => mockDraftValues.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockDraftValues.set(key, value),
    removeItem: async (key: string) => void mockDraftValues.delete(key),
  }),
}));

jest.mock('@/apps/lucid/core/theme', () => ({
  ...jest.requireActual('@/apps/lucid/core/theme'),
  getLucidPalette: () => ({
    accent: '#7654d4',
    accentOn: '#3b2a14',
    accentSoft: '#eee8ff',
    amber: '#9a6200',
    amberSoft: '#fff2ce',
    backgroundDeep: '#fff',
    border: '#ccc',
    borderInteractive: '#999',
    cyan: '#087f8c',
    surface: '#fff',
    surfaceRaised: '#f4f4f4',
    text: '#111',
    textMuted: '#777',
    textSecondary: '#555',
  }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'light' }),
}));

jest.mock('@/apps/lucid/core/hooks/useLucidNow', () => ({
  useLucidNow: () => Date.UTC(2026, 7, 27, 8, 0, 0),
}));

let mockLocale: 'en' | 'fr' | 'es' | 'de' | 'it' = 'en';

jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => {
  const { getLucidContent } = jest.requireActual('@/apps/lucid/core/lib/content');
  return {
    useLucidTrainer: () => ({
      content: { ...getLucidContent(mockLocale), locale: mockLocale },
      addExperiment: mockAddExperiment,
      state: mockState,
      userScope: 'guest',
    }),
  };
});

jest.mock('@/apps/lucid/core/ui/LucidUI', () => ({
  LucidScreen: ({
    children,
    footer,
    testID,
    title,
    trailing,
  }: {
    children: React.ReactNode;
    footer?: React.ReactNode;
    testID?: string;
    title?: string;
    trailing?: React.ReactNode;
  }) => (
    <main data-testid={testID}>
      {title ? <h1>{title}</h1> : null}
      {trailing}
      {children}
      {footer}
    </main>
  ),
  LucidIconAction: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button aria-label={label} onClick={onPress} />
  ),
  LucidButton: ({
    disabled,
    disabledReason,
    label,
    onPress,
    testID,
  }: {
    disabled?: boolean;
    disabledReason?: string;
    label: string;
    onPress: () => void;
    testID?: string;
  }) => (
    <button
      aria-label={label}
      aria-disabled={disabled}
      data-testid={testID}
      disabled={disabled}
      title={disabledReason}
      onClick={onPress}
    >
      {label}
    </button>
  ),
  LucidCard: ({
    children,
    testID,
  }: {
    children: React.ReactNode;
    testID?: string;
  }) => <section data-testid={testID}>{children}</section>,
}));

const { default: LucidMorningScreen } = require('@/apps/lucid/app/lucid/morning');

describe('Lucid morning review form', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDraftValues.clear();
    mockLocale = 'en';
    mockVoiceNoteId = undefined;
    Platform.OS = 'web';
    mockState.preferences.audioCuesEnabled = false;
    mockState.onboarding.audioSafetyAccepted = false;
    mockState.progress = [];
    mockGetVoiceNote.mockReset().mockResolvedValue(null);
    mockLinkVoiceNote.mockReset().mockResolvedValue(undefined);
    mockAddExperiment.mockReset().mockResolvedValue({ id: 'exp_morning_save01' });
  });

  afterEach(cleanup);

  it('starts on writing with a single prompt and no irrelevant cue question', () => {
    render(<LucidMorningScreen />);
    expect(screen.getAllByText('What’s left of your dream?')).toHaveLength(1);
    expect(screen.getByTestId('lucid-morning-recall-text')).toBeTruthy();
    expect(screen.queryByTestId('lucid-morning-next')).toBeNull();
    expect(screen.queryByText('Did you notice a night cue?')).toBeNull();
  });

  it('does not request the microphone on mount, write, or nothing for now', async () => {
    const expectNoMicrophone = () => {
      expect(mockPush).not.toHaveBeenCalled();
      expect(mockMicrophone.getRecordingPermissionsAsync).not.toHaveBeenCalled();
      expect(mockMicrophone.requestRecordingPermissionsAsync).not.toHaveBeenCalled();
      expect(mockMicrophone.useAudioRecorder).not.toHaveBeenCalled();
    };
    render(<LucidMorningScreen />);

    expect(screen.getByTestId('lucid-morning')).toBeTruthy();
    expectNoMicrophone();

    expectNoMicrophone();
    fireEvent.focus(screen.getByTestId('lucid-morning-recall-text'));

    fireEvent.click(screen.getByTestId('lucid-morning-nothing'));
    expectNoMicrophone();
  });

  it('keeps a successful capture locked while the native confirmation is open', async () => {
    Platform.OS = 'ios';
    render(<LucidMorningScreen />);
    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), { target: { value: 'stairs' } });
    const save = screen.getByTestId('lucid-morning-save');
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(1));
    expect(mockReplace).not.toHaveBeenCalled();
    fireEvent.click(save);
    expect(mockAddExperiment).toHaveBeenCalledTimes(1);
    mockAlert.mock.calls[0][2][0].onPress();
    expect(mockReplace).toHaveBeenCalledWith('/lucid/(tabs)/journal');
  });

  it('keeps typed words and allows retry after a rejected write', async () => {
    mockAddExperiment.mockRejectedValueOnce(new Error('disk'));
    render(<LucidMorningScreen />);
    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), { target: { value: 'stairs' } });
    const save = screen.getByTestId('lucid-morning-save');
    fireEvent.click(save);
    await screen.findByText(/Couldn’t save/);
    expect(screen.getByTestId('lucid-morning-recall-text')).toHaveProperty('value', 'stairs');
    expect(mockReplace).not.toHaveBeenCalled();
    fireEvent.click(save);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledTimes(2);
  });

  it('brings back unsaved words after the screen closes, then forgets them once saved', async () => {
    const field = () => screen.getByTestId('lucid-morning-recall-text');
    const first = render(<LucidMorningScreen />);
    fireEvent.change(field(), { target: { value: 'stairs' } });
    first.unmount();
    await waitFor(() => expect(mockDraftValues.size).toBe(1));

    const second = render(<LucidMorningScreen />);
    await screen.findByTestId('lucid-morning-draft-restored');
    expect(field()).toHaveProperty('value', 'stairs');
    fireEvent.click(screen.getByTestId('lucid-morning-save'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    expect(mockDraftValues.size).toBe(0);
    second.unmount();

    render(<LucidMorningScreen />);
    await waitFor(() => expect(field()).toHaveProperty('value', ''));
    expect(screen.queryByTestId('lucid-morning-draft-restored')).toBeNull();
    expect(mockDraftValues.size).toBe(0);
  });

  it('keeps a written dream waiting when a voice note is saved on its own', async () => {
    const first = render(<LucidMorningScreen />);
    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), { target: { value: 'stairs' } });
    first.unmount();
    await waitFor(() => expect(mockDraftValues.size).toBe(1));

    mockVoiceNoteId = 'mvn_morning_note01';
    mockGetVoiceNote.mockResolvedValue({ id: 'mvn_morning_note01', title: 'Corridor', transcript: 'Corridor' });
    const second = render(<LucidMorningScreen />);
    await screen.findByTestId('lucid-morning-voice-link');
    fireEvent.click(screen.getByTestId('lucid-morning-save'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment.mock.calls[0][0].recallText).toBe('Corridor');
    second.unmount();

    mockVoiceNoteId = undefined;
    render(<LucidMorningScreen />);
    await screen.findByTestId('lucid-morning-draft-restored');
    expect(screen.getByTestId('lucid-morning-recall-text')).toHaveProperty('value', 'stairs');
  });

  describe('words left from an earlier morning', () => {
    // The screen's clock reads Aug 27. Only the practice of the evening before Monday belongs to these words.
    const monday = Date.UTC(2026, 7, 24, 7, 30);
    const recall = () => screen.getByTestId('lucid-morning-recall-text');
    const type = (value: string) => fireEvent.change(recall(), { target: { value } });
    const onMonday = (run: () => void) => {
      const clock = jest.spyOn(Date, 'now').mockReturnValue(monday);
      run();
      clock.mockRestore();
    };
    const noteOnly = (value: string) => {
      fireEvent.click(screen.getByTestId('lucid-morning-nothing'));
      fireEvent.click(screen.getByTestId('lucid-morning-details'));
      fireEvent.change(screen.getByLabelText('A few neutral details'), { target: { value } });
    };
    /** Leaves the screen on Monday, then opens it again. */
    const reopenAfter = async (edit: () => void) => {
      const first = render(<LucidMorningScreen />);
      onMonday(edit);
      first.unmount();
      await waitFor(() => expect(mockDraftValues.size).toBe(1));
      const view = render(<LucidMorningScreen />);
      const notice = await screen.findByTestId('lucid-morning-draft-restored');
      expect(notice.textContent).toContain('saved for August 24.');
      return view;
    };
    const saved = async () => {
      fireEvent.click(screen.getByTestId('lucid-morning-save'));
      await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
      return mockAddExperiment.mock.calls[0][0];
    };
    beforeEach(() => {
      mockState.progress = [{ technique: 'mild', practiceDates: ['2026-08-23', '2026-08-26'], updatedAt: 1 }];
    });

    it('saves them under that morning, with its practice', async () => {
      await reopenAfter(() => type('monday dream'));
      expect(screen.getByTestId('lucid-morning-auto-link').textContent).toContain('Aug 23');
      expect(await saved()).toMatchObject({ recallText: 'monday dream', occurredAt: monday });
    });

    it('does the same when the screen stayed open in the background', async () => {
      render(<LucidMorningScreen />);
      await waitFor(() => expect(recall()).toBeTruthy());
      onMonday(() => type('monday dream'));
      expect(screen.getByTestId('lucid-morning-draft-restored').textContent).toContain('saved for August 24.');
      expect(await saved()).toMatchObject({ occurredAt: monday });
    });

    it('dates today a dream typed next to an older note, which the screen shows', async () => {
      await reopenAfter(() => noteOnly('monday note'));
      expect(screen.getByText('monday note')).toBeTruthy();
      type('thursday dream');
      expect(screen.queryByTestId('lucid-morning-draft-restored')).toBeNull();
      expect(screen.getByText('monday note')).toBeTruthy();
      expect(screen.getByTestId('lucid-morning-auto-link').textContent).toContain('Aug 26');
      const input = await saved();
      expect(input).toMatchObject({ recallText: 'thursday dream', notes: 'monday note' });
      expect(input).not.toHaveProperty('occurredAt');
    });

    it('erases them in one press, never with words added since', async () => {
      const view = await reopenAfter(() => type('monday dream'));
      type('monday dream, then thursday');
      expect(screen.queryByTestId('lucid-morning-draft-erase')).toBeNull();
      expect(screen.getByTestId('lucid-morning-draft-restored').textContent).toContain('saved for August 24.');
      type('monday dream');
      fireEvent.click(screen.getByTestId('lucid-morning-draft-erase'));
      expect(recall()).toHaveProperty('value', '');
      expect(screen.queryByTestId('lucid-morning-draft-restored')).toBeNull();
      expect(screen.getByTestId('lucid-morning-speak')).toBeTruthy();
      view.unmount();
      await waitFor(() => expect(mockDraftValues.size).toBe(0));
    });
  });

  it('retries linking the voice note without creating a second experiment', async () => {
    mockVoiceNoteId = 'mvn_morning_note01';
    mockGetVoiceNote.mockResolvedValue({ id: mockVoiceNoteId, transcript: 'a forest' });
    mockLinkVoiceNote.mockRejectedValueOnce(new Error('disk'));
    render(<LucidMorningScreen />);
    await screen.findByTestId('lucid-morning-voice-link');
    fireEvent.click(screen.getByTestId('lucid-morning-save'));
    await screen.findByText(/couldn’t be linked/);
    expect(screen.queryByTestId('lucid-morning-details')).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry link' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledTimes(1);
    expect(mockLinkVoiceNote).toHaveBeenCalledTimes(2);
    expect(mockLinkVoiceNote.mock.calls[1]).toEqual(mockLinkVoiceNote.mock.calls[0]);
  });

  it('keeps neutral context independent of results and lucidity levels', () => {
    render(<LucidMorningScreen />);
    fireEvent.click(screen.getByTestId('lucid-morning-nothing'));
    fireEvent.click(screen.getByTestId('lucid-morning-details'));
    expect(screen.queryByText('MILD')).toBeNull();
    expect(screen.queryByText('Lucid')).toBeNull();
    expect(screen.queryByText('How much of the scene remains?')).toBeNull();
    expect(screen.getByText('How did your sleep feel?')).toBeTruthy();
  });

  it('saves trimmed text in one press and replaces the form only once on web', async () => {
    render(<LucidMorningScreen />);
    const save = screen.getByTestId('lucid-morning-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), { target: { value: '   ' } });
    fireEvent.click(save);
    expect(mockAddExperiment).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), { target: { value: '  the hallway  ' } });
    expect(screen.queryByTestId('lucid-morning-nothing')).toBeNull();
    expect(screen.queryByTestId('lucid-morning-cue-indeterminate')).toBeNull();
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/lucid/(tabs)/journal'));
    expect(takeLucidMorningConfirmation('guest')).toBe('saved');
    fireEvent.click(save);
    expect(mockAlert).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockAddExperiment).toHaveBeenCalledTimes(1);
    expect(mockAddExperiment).toHaveBeenCalledWith({
      submissionId: expect.any(String),
      technique: null,
      preparationMinutes: null,
      result: null,
      lucidityLevel: null,
      recallLevel: null,
      sleepQuality: null,
      factors: [],
      notes: undefined,
      captureMode: 'write',
      recallText: 'the hallway',
      cueOutcome: 'indeterminate',
    });
  });

  it('saves the shortest nothing-for-now path without claiming no dream or no recall', async () => {
    render(<LucidMorningScreen />);

    fireEvent.click(screen.getByTestId('lucid-morning-nothing'));
    const recap = screen.getByTestId('lucid-morning').textContent ?? '';
    expect(recap.toLowerCase()).not.toMatch(/did not dream|no dream|no recall|i did not dream/);
    expect(screen.getAllByText('Nothing captured for now')).toHaveLength(1);
    expect(recap).not.toContain('Not answered');
    expect(screen.queryByTestId('lucid-morning-auto-link')).toBeNull();

    fireEvent.click(screen.getByTestId('lucid-morning-save'));
    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
      submissionId: expect.any(String),
      technique: null,
      preparationMinutes: null,
      result: null,
      lucidityLevel: null,
      recallLevel: null,
      sleepQuality: null,
      factors: [],
      notes: undefined,
      captureMode: 'nothing_for_now',
      cueOutcome: 'indeterminate',
    });
  });

  it('opens the local voice notes route with autoStart and does not ask expo-audio or write a stub', () => {
    render(<LucidMorningScreen />);

    expect(screen.getByText(/The first tap asks for the microphone/)).toBeTruthy();
    expect(screen.getByText(/Recording starts only if you allow it/)).toBeTruthy();
    expect(screen.getByText(/Audio stays on this device and is not synced/)).toBeTruthy();

    fireEvent.click(screen.getByTestId('lucid-morning-speak'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/lucid/morning-voice?autoStart=1');
    expect(screen.getByTestId('lucid-morning-recall-text')).toBeTruthy();
    expect(mockAddExperiment).not.toHaveBeenCalled();
    expect(mockGetVoiceNote).not.toHaveBeenCalled();
    expect(mockLinkVoiceNote).not.toHaveBeenCalled();
  });

  it('resumes the morning capture from a persisted voice note id and links only after save', async () => {
    mockVoiceNoteId = 'mvn_morning_note01';
    mockGetVoiceNote.mockResolvedValue({
      id: 'mvn_morning_note01',
      title: 'Couloir du matin',
      transcript: '  Le même couloir  ',
    });
    render(<LucidMorningScreen />);

    await waitFor(() => expect(mockGetVoiceNote).toHaveBeenCalledWith('guest', 'mvn_morning_note01'));
    expect(mockAddExperiment).not.toHaveBeenCalled();
    expect(mockLinkVoiceNote).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('lucid-morning-voice-link').textContent).toMatch(/Voice note attached/));
    fireEvent.click(screen.getByTestId('lucid-morning-save'));

    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
      submissionId: expect.any(String),
      technique: null,
      preparationMinutes: null,
      result: null,
      lucidityLevel: null,
      recallLevel: null,
      sleepQuality: null,
      factors: [],
      notes: undefined,
      captureMode: 'speak',
      recallText: 'Le même couloir',
      cueOutcome: 'indeterminate',
      voiceCapture: 'local_note',
    });
    await waitFor(() =>
      expect(mockLinkVoiceNote).toHaveBeenCalledWith('guest', 'mvn_morning_note01', 'exp_morning_save01')
    );
    expect(mockLinkVoiceNote.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockAddExperiment.mock.invocationCallOrder[0]
    );
  });

  it('saves a linked local voice note without inventing recall text from a generic title', async () => {
    mockVoiceNoteId = 'mvn_morning_note01';
    mockGetVoiceNote.mockResolvedValue({
      id: 'mvn_morning_note01',
      title: 'Untitled recording',
      transcript: null,
    });
    render(<LucidMorningScreen />);

    await waitFor(() => expect(mockGetVoiceNote).toHaveBeenCalledWith('guest', 'mvn_morning_note01'));
    expect(mockAddExperiment).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('lucid-morning-voice-link')).toBeTruthy());
    expect(screen.queryByTestId('lucid-morning-recall-text')).toBeNull();
    fireEvent.click(screen.getByTestId('lucid-morning-save'));

    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
      submissionId: expect.any(String),
      technique: null,
      preparationMinutes: null,
      result: null,
      lucidityLevel: null,
      recallLevel: null,
      sleepQuality: null,
      factors: [],
      notes: undefined,
      captureMode: 'speak',
      cueOutcome: 'indeterminate',
      voiceCapture: 'local_note',
    });
    expect(mockAddExperiment.mock.calls[0][0].recallText).toBeUndefined();
    await waitFor(() =>
      expect(mockLinkVoiceNote).toHaveBeenCalledWith('guest', 'mvn_morning_note01', 'exp_morning_save01')
    );
  });

  it('ignores an unknown returned voice note id and does not invent a morning review', async () => {
    mockVoiceNoteId = 'mvn_morning_missing01';
    mockGetVoiceNote.mockResolvedValue(null);
    render(<LucidMorningScreen />);
    await waitFor(() => expect(mockGetVoiceNote).toHaveBeenCalledWith('guest', 'mvn_morning_missing01'));
    expect(screen.queryByTestId('lucid-morning-voice-link')).toBeNull();
    expect(screen.getByTestId('lucid-morning-speak')).toBeTruthy();
    expect(mockAddExperiment).not.toHaveBeenCalled();
    expect(mockLinkVoiceNote).not.toHaveBeenCalled();
  });

  it('keeps honest Speak copy in every locale before the tap', () => {
    const expected = {
      en: /The first tap asks for the microphone/,
      fr: /Le premier appui demande le micro/,
      es: /El primer toque pide el micrófono/,
      de: /Der erste Tipp fragt nach dem Mikrofon/,
      it: /Il primo tap chiede il microfono/,
    } as const;
    for (const locale of ['en', 'fr', 'es', 'de', 'it'] as const) {
      cleanup();
      mockLocale = locale;
      render(<LucidMorningScreen />);
      expect(screen.getByText(expected[locale])).toBeTruthy();
      const body = screen.getByTestId('lucid-morning').textContent ?? '';
      expect(body.toLowerCase()).toMatch(/this device|cet appareil|este dispositivo|diesem gerät|questo dispositivo/);
      expect(body.toLowerCase()).toMatch(/not synced|n’est pas synchronisé|no se sincroniza|nicht synchronisiert|non viene sincronizzato/);
    }
  });

  it('clears optional technique, preparation and result through explicit unset controls', async () => {
    render(<LucidMorningScreen />);

    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), {
      target: { value: 'a garden path' },
    });
    fireEvent.click(screen.getByTestId('lucid-morning-details'));

    fireEvent.click(screen.getByRole('radio', { name: 'MILD' }));
    fireEvent.click(screen.getByRole('radio', { name: '10 minutes' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Lucid' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave unset, Which practice did you try?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave unset, How long did you prepare?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave unset, What do you remember about lucidity?' }));
    fireEvent.click(screen.getByTestId('lucid-morning-details-done'));
    fireEvent.click(screen.getByTestId('lucid-morning-save'));

    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
      submissionId: expect.any(String),
      technique: null,
      preparationMinutes: null,
      result: null,
      lucidityLevel: null,
      recallLevel: null,
      sleepQuality: null,
      factors: [],
      notes: undefined,
      captureMode: 'write',
      recallText: 'a garden path',
      cueOutcome: 'indeterminate',
    });
  });

  it('persists optional details selected before returning to the capture', async () => {
    mockState.preferences.audioCuesEnabled = true;
    mockState.onboarding.audioSafetyAccepted = true;
    render(<LucidMorningScreen />);

    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), {
      target: { value: 'the staircase' },
    });
    fireEvent.click(screen.getByTestId('lucid-morning-cue-heard_in_dream'));
    fireEvent.click(screen.getByTestId('lucid-morning-details'));

    fireEvent.click(screen.getByRole('radio', { name: 'MILD' }));
    fireEvent.click(screen.getByRole('radio', { name: '10 minutes' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Lucid' }));
    fireEvent.click(screen.getByRole('radio', { name: 'How much of the scene remains?, 3 out of 5' }));
    fireEvent.click(screen.getByRole('radio', { name: 'How aware did you feel?, 4 out of 5' }));
    fireEvent.click(screen.getByRole('radio', { name: 'How did your sleep feel?, 2 out of 5' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Stress' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'A few neutral details' }), {
      target: { value: '  quiet morning  ' },
    });
    fireEvent.click(screen.getByTestId('lucid-morning-details-done'));
    expect(screen.getByText('MILD')).toBeTruthy();
    expect(screen.getByText('10 minutes')).toBeTruthy();
    fireEvent.click(screen.getByTestId('lucid-morning-save'));

    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
      submissionId: expect.any(String),
      technique: 'mild',
      preparationMinutes: 10,
      result: 'lucid',
      lucidityLevel: 4,
      recallLevel: 3,
      sleepQuality: 2,
      factors: ['stress'],
      notes: 'quiet morning',
      captureMode: 'write',
      recallText: 'the staircase',
      cueOutcome: 'heard_in_dream',
    });
  });

  it('shows the auto-link banner only when real previous-night practice exists', async () => {
    mockState.progress = [
      { technique: 'mild', practiceDates: ['2026-08-27'], updatedAt: 1 },
    ];
    render(<LucidMorningScreen />);

    expect(screen.queryByTestId('lucid-morning-auto-link')).toBeNull();
    fireEvent.click(screen.getByTestId('lucid-morning-nothing'));
    expect(screen.getByTestId('lucid-morning-auto-link').textContent).toContain('Practice linked: MILD');
    expect(screen.getByTestId('lucid-morning-auto-link').textContent).toContain(
      'From a completed program practice'
    );
  });
});
