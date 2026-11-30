/* @jest-environment jsdom */

import React from 'react';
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
  preferences: { timeZone: 'UTC' },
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
    testID,
    title,
    trailing,
  }: {
    children: React.ReactNode;
    testID?: string;
    title?: string;
    trailing?: React.ReactNode;
  }) => (
    <main data-testid={testID}>
      {title ? <h1>{title}</h1> : null}
      {trailing}
      {children}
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
  LucidChoiceCard: ({
    description,
    onPress,
    selected,
    testID,
    title,
  }: {
    description?: string;
    onPress: () => void;
    selected: boolean;
    testID?: string;
    title: string;
  }) => (
    <button aria-pressed={selected} data-testid={testID} onClick={onPress}>
      {title}
      {description ? <span>{description}</span> : null}
    </button>
  ),
  LucidIconTile: () => null,
  LucidPill: ({ label }: { label: string }) => <span>{label}</span>,
}));

const { default: LucidMorningScreen } = require('@/apps/lucid/app/lucid/morning');

async function completeNothingPath(cueLabel = 'Unsure') {
  fireEvent.click(screen.getByTestId('lucid-morning-nothing'));
  fireEvent.click(screen.getByRole('button', { name: cueLabel }));
  fireEvent.click(screen.getByTestId('lucid-morning-next'));
}

describe('Lucid morning review form', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLocale = 'en';
    mockVoiceNoteId = undefined;
    mockState.progress = [];
    mockGetVoiceNote.mockReset().mockResolvedValue(null);
    mockLinkVoiceNote.mockReset().mockResolvedValue(undefined);
    mockAddExperiment.mockReset().mockResolvedValue({ id: 'exp_morning_save01' });
  });

  afterEach(cleanup);

  it('keeps the capture prompt without repeating it as the screen title', () => {
    render(<LucidMorningScreen />);

    expect(screen.getAllByText('Morning check-in')).toHaveLength(1);
    expect(screen.getAllByText('What remains this morning?')).toHaveLength(1);

    fireEvent.click(screen.getByTestId('lucid-morning-write'));
    expect(screen.getAllByText('Morning check-in')).toHaveLength(1);
    expect(screen.queryByText('What remains this morning?')).toBeNull();
    expect(screen.getAllByText('Write what remains')).toHaveLength(1);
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

    fireEvent.click(screen.getByTestId('lucid-morning-write'));
    expectNoMicrophone();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    fireEvent.click(screen.getByTestId('lucid-morning-nothing'));
    expectNoMicrophone();
  });

  it('requires non-empty trimmed write text and a cue before save', async () => {
    render(<LucidMorningScreen />);

    fireEvent.click(screen.getByTestId('lucid-morning-write'));
    const next = screen.getByTestId('lucid-morning-next') as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), {
      target: { value: '   ' },
    });
    expect(next.disabled).toBe(true);
    fireEvent.click(next);
    expect(mockAddExperiment).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), {
      target: { value: '  the hallway  ' },
    });
    fireEvent.click(next);
    expect(screen.getByTestId('lucid-morning-next')).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByTestId('lucid-morning-cue-indeterminate'));
    fireEvent.click(screen.getByTestId('lucid-morning-next'));
    expect(screen.getAllByText('Your morning capture')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('lucid-morning-save'));

    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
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

    await completeNothingPath();
    const recap = screen.getByTestId('lucid-morning').textContent ?? '';
    expect(recap.toLowerCase()).not.toMatch(/did not dream|no dream|no recall|i did not dream/);
    expect(screen.getAllByText('Nothing captured for now')).toHaveLength(1);
    expect(recap).not.toContain('Not answered');
    expect(screen.queryByTestId('lucid-morning-auto-link')).toBeNull();

    fireEvent.click(screen.getByTestId('lucid-morning-save'));
    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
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
    expect(screen.queryByTestId('lucid-morning-recall-text')).toBeNull();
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
    fireEvent.click(screen.getByTestId('lucid-morning-cue-indeterminate'));
    fireEvent.click(screen.getByTestId('lucid-morning-next'));
    fireEvent.click(screen.getByTestId('lucid-morning-save'));

    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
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
    fireEvent.click(screen.getByTestId('lucid-morning-cue-indeterminate'));
    fireEvent.click(screen.getByTestId('lucid-morning-next'));
    fireEvent.click(screen.getByTestId('lucid-morning-save'));

    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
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

    fireEvent.click(screen.getByTestId('lucid-morning-write'));
    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), {
      target: { value: 'a garden path' },
    });
    fireEvent.click(screen.getByTestId('lucid-morning-next'));
    fireEvent.click(screen.getByTestId('lucid-morning-cue-indeterminate'));
    fireEvent.click(screen.getByTestId('lucid-morning-next'));
    fireEvent.click(screen.getByTestId('lucid-morning-details'));

    fireEvent.click(screen.getByRole('button', { name: 'MILD' }));
    fireEvent.click(screen.getByRole('button', { name: '10 minutes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lucid' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave unset, Which practice did you try?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave unset, How long did you prepare?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave unset, What do you remember about lucidity?' }));
    fireEvent.click(screen.getByTestId('lucid-morning-details-done'));
    fireEvent.click(screen.getByTestId('lucid-morning-save'));

    await waitFor(() => expect(mockAddExperiment).toHaveBeenCalledTimes(1));
    expect(mockAddExperiment).toHaveBeenCalledWith({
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

  it('persists optional details selected before returning to recap', async () => {
    render(<LucidMorningScreen />);

    fireEvent.click(screen.getByTestId('lucid-morning-write'));
    fireEvent.change(screen.getByTestId('lucid-morning-recall-text'), {
      target: { value: 'the staircase' },
    });
    fireEvent.click(screen.getByTestId('lucid-morning-next'));
    fireEvent.click(screen.getByTestId('lucid-morning-cue-heard_in_dream'));
    fireEvent.click(screen.getByTestId('lucid-morning-next'));
    fireEvent.click(screen.getByTestId('lucid-morning-details'));

    fireEvent.click(screen.getByRole('button', { name: 'MILD' }));
    fireEvent.click(screen.getByRole('button', { name: '10 minutes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lucid' }));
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
    await completeNothingPath();
    expect(screen.getByTestId('lucid-morning-auto-link').textContent).toContain('Practice linked: MILD');
    expect(screen.getByTestId('lucid-morning-auto-link').textContent).toContain(
      'From a completed program practice'
    );
  });
});
