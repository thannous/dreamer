import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native-legacy';
import { RecordingConversation } from '../RecordingConversation';
import { DoorQuestionNote } from '../DoorQuestionNote';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { TID } from '@/shared/platform/testIDs';

jest.mock('react-native/Libraries/Components/Keyboard/Keyboard', () => ({
  __esModule: true,
  default: { dismiss: jest.fn() },
}));
jest.mock('react-native/Libraries/Components/ScrollView/ScrollView', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { __esModule: true, default: React.forwardRef(function MockScrollView(props: any, ref: any) {
    React.useImperativeHandle(ref, () => ({ scrollToEnd: jest.fn() }));
    return <View {...props} />;
  }) };
});
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'dark' }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({ getNoctaliaDesignTokens: () => ({
  text: { primary: '#fff', secondary: '#aaa' }, surface: { raised: '#111', border: '#444' },
  accent: { text: '#ddd' }, action: { primary: '#ddd', primaryText: '#111' },
}) }));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/apps/dreamer/features/capture/ui/MicButton', () => {
  const { Pressable } = require('react-native');
  return {
    MicButton: ({ onPress, interaction, testID, accessibilityLabel }: {
      onPress: () => void; interaction: string; testID: string; accessibilityLabel: string;
    }) => <Pressable onPress={onPress} disabled={interaction === 'disabled'} testID={testID} accessibilityLabel={accessibilityLabel} />,
  };
});

function props() {
  return {
    transcript: 'Un jardin.', answer: '', storyTranscript: 'Un jardin.', question: 'Que te revient-il de ce jardin ?', loading: false,
    done: false, disabled: false, voiceSupported: true,
    voiceStatus: 'idle' as const, onVoice: jest.fn(), onMute: jest.fn(async () => {}), onReview: jest.fn(), onRestart: jest.fn(),
    onAnswerChange: jest.fn(), onAnswerSubmit: jest.fn(),
  };
}

it('places a single microphone on the empty page, then beside the reply', async () => {
  const callbacks = { ...props(), transcript: '', storyTranscript: '', question: null };
  const view = render(<RecordingConversation {...callbacks} roomForMic />);
  const mic = TID.Button.RecordToggle;
  expect(view.getAllByTestId(mic)).toHaveLength(1);
  fireEvent.press(within(view.getByTestId('capture-chat-thread')).getByTestId(mic));
  expect(callbacks.onVoice).toHaveBeenCalledTimes(1);
  fireEvent.press(view.getByText('recording.conversation.begin', { includeHiddenElements: true }));
  expect(callbacks.onVoice).toHaveBeenCalledTimes(2);
  view.rerender(<RecordingConversation {...callbacks} roomForMic voiceStatus="recording" answer="Un jardin." />);
  await act(async () => { fireEvent.press(within(view.getByTestId('capture-chat-thread')).getByTestId(mic)); });
  expect(callbacks.onMute).toHaveBeenCalledTimes(1);
  view.rerender(<RecordingConversation {...callbacks} roomForMic answer="Un jardin." />);
  expect(view.getAllByTestId(mic)).toHaveLength(1);
  expect(within(view.getByTestId('capture-chat-thread')).queryByTestId(mic)).toBeNull();
  view.rerender(<RecordingConversation {...callbacks} roomForMic voiceSupported={false} />);
  expect(view.queryByTestId(mic)).toBeNull();
});

it('keeps the door prompt out of the voice transcript, questions and replies', () => {
  const callbacks = { ...props(), transcript: '', storyTranscript: '', question: null };
  function FirstDream() {
    const [folded, setFolded] = React.useState(false);
    const { colors, mode } = useTheme();
    return <RecordingConversation {...callbacks} marginNote={
      <DoorQuestionNote association="start" tokens={getNoctaliaDesignTokens(colors, mode)}
        folded={folded} onToggle={() => setFolded(!folded)} />
    } />;
  }
  const view = render(<FirstDream />);
  const question = 'onboarding.story.explore.followup_start';
  expect(view.getByText(question)).toBeTruthy();
  expect(view.queryByTestId('recording-conversation-question')).toBeNull();
  expect(view.getByTestId('recording-conversation-answer').props.value).toBe('');
  fireEvent.press(view.getByLabelText('recording.door_question.hide'));
  expect(view.queryByText(question)).toBeNull();
  fireEvent.press(view.getByLabelText('recording.door_question.show'));
  expect(view.getByText(question)).toBeTruthy();
  expect(callbacks.onAnswerChange).not.toHaveBeenCalled();
  expect(callbacks.onAnswerSubmit).not.toHaveBeenCalled();
  expect(callbacks.onVoice).not.toHaveBeenCalled();
  fireEvent.changeText(view.getByTestId('recording-conversation-answer'), 'Un jardin.');
  expect(callbacks.onAnswerChange).toHaveBeenCalledWith('Un jardin.');
});

it('keeps permission preparation distinct from an actually listening microphone', async () => {
  const callbacks = props();
  const view = render(<RecordingConversation {...callbacks} voiceStatus="preparing" />);
  fireEvent.press(view.getByTestId(TID.Button.RecordToggle));
  expect(callbacks.onVoice).not.toHaveBeenCalled();
  expect(view.queryByText('recording.conversation.listening')).toBeNull();
  view.rerender(<RecordingConversation {...callbacks} voiceStatus="recording" />);
  expect(view.getByText('recording.conversation.listening')).toBeTruthy();
  expect(within(view.getByTestId('recording-conversation-question')).getByText(callbacks.question!)).toBeTruthy();
  fireEvent.press(view.getByTestId(TID.Button.RecordToggle));
  await waitFor(() => expect(callbacks.onMute).toHaveBeenCalledTimes(1));
  expect(callbacks.onAnswerSubmit).not.toHaveBeenCalled();
});

it('persists typed answers on change and explicitly submits before the next question', async () => {
  const callbacks = props();
  const view = render(<RecordingConversation {...callbacks} />);
  fireEvent.press(view.getByTestId('recording-conversation-submit'));
  expect(callbacks.onAnswerSubmit).not.toHaveBeenCalled();
  fireEvent.changeText(view.getByTestId('recording-conversation-answer'), 'Une porte ouverte.');
  expect(callbacks.onAnswerChange).toHaveBeenLastCalledWith('Une porte ouverte.');
  view.rerender(<RecordingConversation {...callbacks} answer="Une porte ouverte." />);
  expect(callbacks.onAnswerSubmit).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.press(view.getByTestId('recording-conversation-submit'));
  });
  expect(callbacks.onAnswerSubmit).toHaveBeenCalledTimes(1);
  view.rerender(<RecordingConversation {...callbacks} answer="" />);
  await waitFor(() => expect(view.getByTestId('recording-conversation-answer').props.value).toBe(''));
});

it('allows review after completion', () => {
  const callbacks = props();
  const view = render(<RecordingConversation {...callbacks} />);
  view.rerender(<RecordingConversation {...callbacks} done />);
  fireEvent.press(view.getByTestId('capture-chat-user'));
  expect(callbacks.onReview).toHaveBeenCalledTimes(1);
});

it('starts dictation from the reply editor without clearing the persisted typed answer', () => {
  const callbacks = props();
  const view = render(<RecordingConversation {...callbacks} />);
  fireEvent.changeText(view.getByTestId('recording-conversation-answer'), 'Une porte ouverte.');
  fireEvent.press(view.getByTestId(TID.Button.RecordToggle));
  expect(callbacks.onVoice).toHaveBeenCalledTimes(1);
  expect(callbacks.onAnswerChange).toHaveBeenCalledTimes(1);
  expect(callbacks.onAnswerChange).toHaveBeenLastCalledWith('Une porte ouverte.');
  expect(callbacks.onAnswerSubmit).not.toHaveBeenCalled();
  view.rerender(<RecordingConversation {...callbacks} voiceStatus="recording" />);
  expect(view.getByText('recording.conversation.listening')).toBeTruthy();
});

it('disables reply dictation while busy and hides it when speech is unsupported', () => {
  const callbacks = props();
  const view = render(<RecordingConversation {...callbacks} />);
  view.rerender(<RecordingConversation {...callbacks} loading />);
  fireEvent.press(view.getByTestId(TID.Button.RecordToggle));
  expect(callbacks.onVoice).not.toHaveBeenCalled();
  view.rerender(<RecordingConversation {...callbacks} voiceSupported={false} />);
  expect(view.queryByTestId(TID.Button.RecordToggle)).toBeNull();
});


it('offers writing and mute while listening without submitting the answer', async () => {
  const callbacks = props();
  const view = render(<RecordingConversation {...callbacks} voiceStatus="recording" />);
  fireEvent.press(view.getByTestId(TID.Button.RecordToggle));
  await waitFor(() => expect(callbacks.onMute).toHaveBeenCalledTimes(1));
  expect(callbacks.onVoice).not.toHaveBeenCalled();
  expect(callbacks.onAnswerSubmit).not.toHaveBeenCalled();
  view.rerender(<RecordingConversation {...callbacks} voiceStatus="idle" />);
  await waitFor(() => expect(view.getByTestId('recording-conversation-answer').props.editable).toBe(true));
  await waitFor(() => expect(view.getByTestId('recording-conversation-answer')).toBeTruthy());
  expect(callbacks.onMute).toHaveBeenCalledTimes(1);
});


it('lets the whole story card open manual editing and keeps completion separate from mute', async () => {
  const callbacks = { ...props(), answer: 'Une porte.' };
  const view = render(<RecordingConversation {...callbacks} />);
  fireEvent.press(view.getByTestId('recording-voice-preview'));
  expect(callbacks.onReview).toHaveBeenCalledTimes(1);
  fireEvent.press(view.getByTestId('recording-conversation-submit'));
  await waitFor(() => expect(callbacks.onAnswerSubmit).toHaveBeenCalledTimes(1));
  expect(callbacks.onMute).not.toHaveBeenCalled();
  expect(callbacks.onVoice).not.toHaveBeenCalled();
});


it('prefills the reply editor with dictation and keeps the completed story separate', async () => {
  const callbacks = { ...props(), answer: 'Une porte ouverte.', transcript: 'Un jardin. Une porte ouverte.' };
  const view = render(<RecordingConversation {...callbacks} voiceStatus="recording" />);
  expect(view.getByTestId('recording-conversation-answer').props.value).toBe('Une porte ouverte.');
  expect(view.getByTestId('recording-conversation-answer').props.editable).toBe(false);
  expect(view.getByTestId('recording-voice-preview').props.children).toBe('Un jardin.');
  fireEvent.press(view.getByTestId(TID.Button.RecordToggle));
  await waitFor(() => expect(callbacks.onMute).toHaveBeenCalledTimes(1));
  view.rerender(<RecordingConversation {...callbacks} voiceStatus="idle" />);
  await waitFor(() => expect(view.getByTestId('recording-conversation-answer').props.editable).toBe(true));
  expect(view.getByTestId('recording-conversation-answer').props.value).toBe('Une porte ouverte.');
  fireEvent.changeText(view.getByTestId('recording-conversation-answer'), 'Une porte bleue.');
  expect(callbacks.onAnswerChange).toHaveBeenLastCalledWith('Une porte bleue.');
});


it('keeps the inline finish action available during dictation without making the transcript editable', async () => {
  const callbacks = { ...props(), answer: 'Une porte.' };
  const view = render(<RecordingConversation {...callbacks} voiceStatus="recording" />);
  expect(view.getByTestId('recording-conversation-answer').props.editable).toBe(false);
  expect(view.getAllByTestId(TID.Button.RecordToggle)).toHaveLength(1);
  fireEvent.press(view.getByTestId('recording-conversation-submit'));
  await waitFor(() => expect(callbacks.onAnswerSubmit).toHaveBeenCalledTimes(1));
  expect(callbacks.onVoice).not.toHaveBeenCalled();
});

it('asks nothing before the first dream, even while its first dictated answer grows', () => {
  const callbacks = { ...props(), question: null, storyTranscript: '', transcript: '', answer: '' };
  const view = render(<RecordingConversation {...callbacks} voiceStatus="recording" />);
  expect(view.queryByTestId('recording-conversation-question')).toBeNull();
  view.rerender(<RecordingConversation {...callbacks} transcript="Un jardin." answer="Un jardin." voiceStatus="recording" />);
  expect(view.queryByTestId('recording-conversation-question')).toBeNull();
  expect(view.getByTestId('recording-listening-status')).toBeTruthy();
  view.rerender(<RecordingConversation {...callbacks} transcript="Un jardin." answer="Un jardin." voiceStatus="idle" />);
  expect(view.queryByTestId('recording-listening-status')).toBeNull();
  expect(view.queryByTestId('recording-conversation-question')).toBeNull();
  // Once the dream has a first part, the follow-up question appears.
  view.rerender(<RecordingConversation {...callbacks} storyTranscript="Un jardin." transcript="Un jardin." voiceStatus="idle" />);
  expect(within(view.getByTestId('recording-conversation-question')).getByText('dream_recall.question.what_else')).toBeTruthy();
});

it('offers restarting for existing content and hides it for an empty story', () => {
  const callbacks = props();
  const view = render(<RecordingConversation {...callbacks} />);
  fireEvent.press(view.getByTestId('recording-conversation-restart'));
  expect(callbacks.onRestart).toHaveBeenCalledTimes(1);
  expect(callbacks.onReview).not.toHaveBeenCalled();
  view.rerender(<RecordingConversation {...callbacks} disabled />);
  expect(view.getByTestId('recording-conversation-restart')).toBeDisabled();
  view.rerender(<RecordingConversation {...callbacks} transcript="" storyTranscript="" />);
  expect(view.queryByTestId('recording-conversation-restart')).toBeNull();
});


it('keeps native sizing text in sync with disabled dictation and subsequent edits', () => {
  const callbacks = { ...props(), answer: 'Une plage.', voiceStatus: 'recording' as const };
  const view = render(<RecordingConversation {...callbacks} />);
  const input = () => view.getByTestId('recording-conversation-answer');
  const measurement = () => view.getByTestId('recording-conversation-answer-measurement', { includeHiddenElements: true });
  expect(input().props.editable).toBe(false);
  view.rerender(<RecordingConversation {...callbacks} answer="Une plage. Des vagues, des rochers et un chemin qui longe la mer." />);
  expect(measurement().props.children).toBe(input().props.value);
  expect(view.queryByTestId('recording-conversation-answer-measurement')).toBeNull();
  view.rerender(<RecordingConversation {...callbacks} voiceStatus="idle" answer="Une plage." />);
  expect(measurement().props.children).toBe('Une plage.');
  expect(input().props.editable).toBe(true);
});


it('shows an empty answer field immediately without opening the keyboard', () => {
  const view = render(<RecordingConversation {...props()} transcript="" storyTranscript="" question={null} />);
  expect(view.getByTestId('recording-conversation-answer').props.editable).toBe(true);
  expect(view.getByTestId('recording-conversation-answer').props.autoFocus).toBe(false);
  expect(view.getByTestId('recording-conversation-submit')).toBeDisabled();
  expect(view.queryByTestId('recording-conversation-type')).toBeNull();
  expect(view.queryByTestId('recording-direction-place')).toBeNull();
});
