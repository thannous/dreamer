/* @jest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { createLucidSignalTrainingPlan } from '@/apps/lucid/features/signal-training/model';

const mockStart = jest.fn();
const mockPause = jest.fn();
const mockResume = jest.fn();
const mockStop = jest.fn();
const mockReplace = jest.fn();
const mockLoadCompletedAt = jest.fn();
const mockSaveCompletedAt = jest.fn();
let mockConsent = true;
let mockSensitive = false;
let mockExperiments: { id: string; occurredAt: number; cueOutcome: string }[] = [];
let mockTraining = { status: 'idle', moment: { phase: 'settle' } as Record<string, unknown>, failed: false, isLoaded: true };
let mockOnComplete: () => void = () => undefined;

jest.mock('react-native', () => {
  const native = jest.requireActual('@/tests/react-native-stub');
  return {
    ...native,
    AccessibilityInfo: { announceForAccessibility: jest.fn() },
    Pressable: ({ children, onPress, testID }: any) => (
      <button data-testid={testID} onClick={onPress}>{children}</button>
    ),
    ScrollView: ({ children }: any) => <div>{children}</div>,
    Text: ({ children, testID }: any) => <span data-testid={testID}>{children}</span>,
    View: ({ children, testID }: any) => <div data-testid={testID}>{children}</div>,
  };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/apps/lucid/core/ui/LucidArtStatusBar', () => ({ LucidArtStatusBar: () => null }));
jest.mock('expo-router', () => ({
  router: { canGoBack: () => false, back: jest.fn(), replace: (...args: unknown[]) => mockReplace(...args) },
  useFocusEffect: jest.fn(),
}));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'light' }) }));
jest.mock('@/apps/lucid/core/theme', () => ({
  ...jest.requireActual('@/apps/lucid/core/theme'),
  getLucidPalette: () => ({ textSecondary: '#4f6467' }),
}));
jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => ({
  useLucidTrainer: () => ({
    userScope: 'guest',
    content: { locale: 'en' },
    state: {
      onboarding: {
        audioSafetyAccepted: mockConsent,
        wakeSensitivity: mockSensitive ? 'sensitive' : 'not_sensitive',
        sleepSchedule: { bedtime: '22:45', wakeTime: '07:15', timeZone: 'Europe/Paris' },
      },
      preferences: { audioVolume: 0.25 },
      experiments: mockExperiments,
    },
  }),
}));
jest.mock('@/apps/lucid/features/signal-training/storage', () => ({
  loadLucidSignalTrainingCompletedAt: (...args: unknown[]) => mockLoadCompletedAt(...args),
  saveLucidSignalTrainingCompletedAt: (...args: unknown[]) => mockSaveCompletedAt(...args),
}));
jest.mock('@/apps/lucid/features/signal-training/useLucidSignalTraining', () => ({
  useLucidSignalTraining: ({ onComplete }: { onComplete: () => void }) => {
    mockOnComplete = onComplete;
    return { ...mockTraining, start: mockStart, pause: mockPause, resume: mockResume, stop: mockStop };
  },
}));
jest.mock('@/apps/lucid/core/ui/LucidUI', () => ({
  LucidScreen: ({ children, footer, testID, trailing }: any) => (
    <main data-testid={testID}>{trailing}{children}{footer}</main>
  ),
  LucidCard: ({ children }: any) => <section>{children}</section>,
  LucidIconAction: ({ label, onPress }: any) => <button onClick={onPress}>{label}</button>,
  LucidButton: ({ disabled, disabledReason, label, onPress, testID }: any) => (
    <div>
      <button data-testid={testID} disabled={disabled} onClick={onPress}>{label}</button>
      {disabled ? <span>{disabledReason}</span> : null}
    </div>
  ),
  LucidChoiceCard: ({ description, onPress, testID, title }: any) => (
    <button data-testid={testID} onClick={onPress}>{title} {description}</button>
  ),
  LucidToggleRow: ({ onValueChange, testID, title, value }: any) => (
    <button data-testid={testID} onClick={() => onValueChange(!value)}>{title}</button>
  ),
}));

const { default: SignalTrainingScreen } = require('@/apps/lucid/app/lucid/signal-training');

const startButton = () => screen.getByTestId('lucid-signal-training-start') as HTMLButtonElement;

describe('Lucid signal training screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConsent = true;
    mockSensitive = false;
    mockExperiments = [];
    mockTraining = { status: 'idle', moment: { phase: 'settle' }, failed: false, isLoaded: true };
    mockLoadCompletedAt.mockResolvedValue(null);
    mockSaveCompletedAt.mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  it('starts the full guided training once the speaker is confirmed', async () => {
    render(<SignalTrainingScreen />);
    await waitFor(() => expect(mockLoadCompletedAt).toHaveBeenCalledWith('guest'));
    expect(startButton().disabled).toBe(true);
    expect(screen.getByText('Confirm the phone speaker first.')).not.toBeNull();
    fireEvent.click(screen.getByTestId('lucid-signal-training-speaker'));
    fireEvent.click(startButton());
    expect(mockStart).toHaveBeenCalledWith(
      createLucidSignalTrainingPlan({ length: 'full', practicedBefore: false })
    );
  });

  it('shortens the guidance on later nights and follows the chosen duration', async () => {
    mockLoadCompletedAt.mockResolvedValue(1);
    render(<SignalTrainingScreen />);
    await waitFor(() =>
      expect(screen.getByTestId('lucid-signal-training-short').textContent).toContain('about 5 min')
    );
    fireEvent.click(screen.getByTestId('lucid-signal-training-speaker'));
    fireEvent.click(screen.getByTestId('lucid-signal-training-short'));
    fireEvent.click(startButton());
    expect(mockStart).toHaveBeenCalledWith(
      createLucidSignalTrainingPlan({ length: 'short', practicedBefore: true })
    );
  });

  it.each([
    ['missing consent', () => { mockConsent = false; }, /Accept the audio safety rules/],
    ['sensitive sleep', () => { mockSensitive = true; }, /paused for now/],
    ['two signal wakes', () => {
      mockExperiments = [1, 2].map((id) => ({ id: `${id}`, occurredAt: id, cueOutcome: 'heard_woke' }));
    }, /paused for now/],
  ])('stays closed with %s', async (_name, arrange, reason) => {
    arrange();
    render(<SignalTrainingScreen />);
    await waitFor(() => expect(mockLoadCompletedAt).toHaveBeenCalled());
    fireEvent.click(screen.getByTestId('lucid-signal-training-speaker'));
    expect(startButton().disabled).toBe(true);
    expect(screen.getByText(reason)).not.toBeNull();
  });

  it('shows one instruction at a time and always offers a way out', async () => {
    mockTraining = { ...mockTraining, status: 'running', moment: { phase: 'guided', guidance: 2 } };
    const view = render(<SignalTrainingScreen />);
    await waitFor(() => expect(mockLoadCompletedAt).toHaveBeenCalled());
    const instruction = () => screen.getByTestId('lucid-signal-training-instruction').textContent;
    expect(instruction()).toBe('Ask yourself sincerely: am I dreaming?');
    fireEvent.click(screen.getByTestId('lucid-signal-training-pause'));
    expect(mockPause).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('lucid-signal-training-stop'));
    expect(mockStop).toHaveBeenCalledTimes(1);

    mockTraining = { ...mockTraining, status: 'paused', failed: true };
    view.rerender(<SignalTrainingScreen />);
    expect(screen.getByText(/could not play/)).not.toBeNull();
    fireEvent.click(screen.getByTestId('lucid-signal-training-resume'));
    expect(mockResume).toHaveBeenCalledTimes(1);

    mockTraining = { ...mockTraining, status: 'done', failed: false };
    view.rerender(<SignalTrainingScreen />);
    expect(instruction()).toBe('Training complete. Good night.');
    fireEvent.click(screen.getByTestId('lucid-signal-training-finish'));
    expect(mockReplace).toHaveBeenCalledWith('/lucid/(tabs)/night');
  });

  it('remembers a completed training for this account', async () => {
    render(<SignalTrainingScreen />);
    await waitFor(() => expect(mockLoadCompletedAt).toHaveBeenCalled());
    mockOnComplete();
    expect(mockSaveCompletedAt).toHaveBeenCalledWith('guest', expect.any(Number));
  });
});
