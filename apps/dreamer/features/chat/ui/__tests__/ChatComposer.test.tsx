/* @jest-environment jsdom */

import React, { createRef } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { ChatComposer, type ChatComposerHandle } from '@/apps/dreamer/features/chat/ui/ChatComposer';
import { TID } from '@/shared/platform/testIDs';
import { clearUnsentDrafts, confirmedChatDraft, getChatDraft } from '../../unsentDrafts';
import { createDreamChatSend } from '../../send';
import type { ChatMessage } from '@/apps/dreamer/core/types';

jest.mock('../SuggestionNote', () => ({
  SuggestionNote: ({ canAppend, onAppend, onDismiss }: {
    canAppend: boolean; onAppend: () => void; onDismiss: () => void;
  }) => (
    <div>
      <button data-testid="append" disabled={!canAppend} onClick={onAppend} />
      <button data-testid="dismiss" onClick={onDismiss} />
    </div>
  ),
}));

jest.mock('@/apps/dreamer/features/chat/ui/Composer', () => ({
  Composer: {
    Root: ({
      value,
      onChangeText,
      onSend,
      children,
      testID,
      sendTestID,
    }: {
      value: string;
      onChangeText: (text: string) => void;
      onSend: (text?: string) => void;
      children: React.ReactNode;
      testID: string;
      sendTestID: string;
    }) => (
      <div>
        <textarea
          data-testid={testID}
          value={value}
          onChange={(event) => onChangeText(event.currentTarget.value)}
        />
        <button data-testid={sendTestID} onClick={() => onSend()} />
        <button data-testid="voice-send" onClick={() => onSend('  Dicté  ')} />
        <button data-testid="voice-quote" onClick={() => onSend('  “What stayed?”  ')} />
        {children}
      </div>
    ),
    Header: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Footer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Body: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Input: () => null,
    MicButton: () => null,
    SendButton: () => null,
  },
}));

afterEach(cleanup);
afterEach(clearUnsentDrafts);

describe('ChatComposer', () => {
  const renderDraft = (key = 'guest:dream') => {
    const ref = createRef<ChatComposerHandle>();
    const send = jest.fn();
    const view = render(<ChatComposer ref={ref} draftKey={key} onSendText={send} placeholder="Message"
      isLoading={false} isDisabled={false} transcriptionLocale="en-US" footer={null} header={null} />);
    const input = screen.getByTestId(TID.Chat.Input) as HTMLTextAreaElement;
    return { ref, view, send, input };
  };

  it('prepares an angle, remembers the edit on return and sends it only on an explicit press', () => {
    const first = renderDraft();
    const suggestion = { text: 'Which image?', category: 'symbols' as const };
    act(() => first.ref.current?.prepare(suggestion));
    expect(first.input.value).toBe(suggestion.text);
    fireEvent.change(first.input, { target: { value: 'Why a blue door?' } });
    expect(first.send).not.toHaveBeenCalled();
    first.view.unmount();
    const next = renderDraft();
    expect(next.input.value).toBe('Why a blue door?');
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(next.send).toHaveBeenCalledTimes(1);
    expect(next.send).toHaveBeenCalledWith('Why a blue door?', suggestion);
    act(() => next.ref.current?.clearSentText('Why a blue door?'));
    expect(next.input.value).toBe('');
  });

  it('refuses to overwrite a draft with a suggestion and appends only with permission', () => {
    const { ref, input, send } = renderDraft();
    fireEvent.change(input, { target: { value: 'My words' } });
    act(() => ref.current?.prepare({ text: 'A new idea' }));
    expect(input.value).toBe('My words');
    fireEvent.click(screen.getByTestId('dismiss'));
    expect(input.value).toBe('My words');
    act(() => ref.current?.prepare({ text: 'A second idea' }));
    fireEvent.click(screen.getByTestId('append'));
    expect(input.value).toBe('My words\nA second idea');
    expect(send).not.toHaveBeenCalled();
  });

  it('leaves a quoted invitation unsent until there is an answer', () => {
    const { ref, input, send } = renderDraft();
    const invitation = { text: '“What stayed?”\n', reply: true as const };
    act(() => ref.current?.prepare(invitation));
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(send).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: invitation.text + 'The sea.' } });
    fireEvent.click(screen.getByTestId('voice-quote'));
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(send).toHaveBeenCalledWith('“What stayed?”\nThe sea.', invitation);
  });

  it('retains the draft when the user leaves during a request before the reply arrives', () => {
    const first = renderDraft();
    const message = 'Which of my memories came back?';
    fireEvent.change(first.input, { target: { value: message } });
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    act(() => first.ref.current?.markSubmitting(message, 'turn-one'));
    first.view.rerender(<ChatComposer ref={first.ref} draftKey="guest:dream" onSendText={first.send}
      placeholder="Message" isLoading submitting isDisabled={false} transcriptionLocale="en-US"
      footer={null} header={null} />);
    expect(first.input.value).toBe('');
    first.view.unmount();
    const second = renderDraft();
    expect(second.input.value).toBe(message);
    expect(second.send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(second.send).toHaveBeenCalledWith(message, undefined, 'turn-one');
    fireEvent.change(second.input, { target: { value: message + ' A garden?' } });
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(second.send).toHaveBeenLastCalledWith(message + ' A garden?');
  });

  it('keeps the original id through sync, then settles only that request when history arrives', () => {
    const first = renderDraft('user:local');
    const angle = { text: 'Which image?', category: 'symbols' as const };
    act(() => first.ref.current?.prepare(angle));
    act(() => first.ref.current?.markSubmitting(angle.text, 'turn-one'));
    first.view.rerender(<ChatComposer ref={first.ref} draftKey="user:client:dream" onSendText={first.send}
      placeholder="Message" isLoading submitting isDisabled={false} transcriptionLocale="en-US"
      footer={null} header={null} />);
    first.view.unmount();
    expect(getChatDraft('user:local').text).toBe('');
    const second = renderDraft('user:client:dream');
    act(() => second.ref.current?.prepare({ text: 'Another question' }));
    expect(second.input.value).toBe(angle.text);
    fireEvent.change(second.input, { target: { value: '  Which image? ' } });
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(second.send).toHaveBeenCalledWith(angle.text, angle, 'turn-one');
    const confirmed = confirmedChatDraft('user:client:dream', [
      { id: 'turn-one', role: 'user', text: angle.text },
      { id: 'reply-one', role: 'model', text: 'The sea.' },
    ]);
    expect(confirmed?.clientRequestId).toBe('turn-one');
    act(() => second.ref.current?.clearSentText(angle.text, confirmed!.clientRequestId));
    expect(second.input.value).toBe('');
    second.view.unmount();
    expect(renderDraft('user:client:dream').input.value).toBe('');
  });

  it('gives the retry card the field without losing the request if the screen closes', () => {
    const first = renderDraft();
    const message = 'Which image?';
    fireEvent.change(first.input, { target: { value: message } });
    act(() => first.ref.current?.markSubmitting(message, 'turn-one'));
    first.view.rerender(<ChatComposer ref={first.ref} draftKey="guest:dream" retryRequestId="turn-one"
      onSendText={first.send} placeholder="Message" isLoading={false} isDisabled={false}
      transcriptionLocale="en-US" footer={null} header={null} />);
    expect(first.input.value).toBe('');
    first.view.unmount();
    const second = renderDraft();
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(second.send).toHaveBeenCalledWith(message, undefined, 'turn-one');
    fireEvent.change(second.input, { target: { value: 'Edited' } });
    fireEvent.change(second.input, { target: { value: message } });
    act(() => second.ref.current?.clearSentText(message, 'turn-one'));
    expect(second.input.value).toBe(message);
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(second.send).toHaveBeenLastCalledWith(message);
  });

  it('settles an immediate reply even before the submitting render', () => {
    const { ref, input } = renderDraft();
    fireEvent.change(input, { target: { value: 'Which image?' } });
    act(() => {
      ref.current?.markSubmitting('Which image?', 'turn-one');
      ref.current?.clearSentText('Which image?', 'turn-one');
    });
    expect(input.value).toBe('');
    expect(getChatDraft('guest:dream').text).toBe('');
  });

  it('recovers the accepted turn after navigation between a server commit and its acknowledgement', async () => {
    const key = 'user:client:dream';
    const first = renderDraft(key);
    const operation = createDreamChatSend();
    const text = 'Which image?';
    const history: ChatMessage[] = [];
    const onReply = jest.fn();
    fireEvent.change(first.input, { target: { value: text } });
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    const requestId = 'turn-one';
    await act(async () => {
      const result = await operation.send({
        dream: {
          id: 12, remoteId: 97, transcript: 'A garden', title: 'Garden', dreamType: 'Everyday Dream',
          interpretation: '', shareableQuote: '', imageUrl: '', chatHistory: [],
        },
        userId: 'user', mock: false, text, displayText: text, requestId, language: 'en', baseMessages: [],
        onAccepted: () => first.ref.current?.markSubmitting(text, requestId),
        onReply, onDelta: jest.fn(),
      }, {
        createId: () => 'new-id', now: () => 10, getFingerprint: async () => 'device',
        syncDream: async dream => dream, updateDream: async () => {}, applyServerDream: async () => {},
        requestReply: async (_dreamId, message, _lang, _context, _device, options) => {
          history.push({ id: options!.clientRequestId!, role: 'user', text: message },
            { id: 'reply-one', role: 'model', text: 'The sea.' });
          operation.cancel();
          first.view.unmount();
          return { text: 'The sea.' };
        },
      });
      expect(result.status).toBe('cancelled');
    });
    expect(onReply).not.toHaveBeenCalled();
    const reopened = renderDraft(key);
    expect(reopened.send).not.toHaveBeenCalled();
    expect(getChatDraft(key).clientRequestId).toBe(requestId);
    const committed = confirmedChatDraft(key, history);
    expect(committed?.clientRequestId).toBe(requestId);
    act(() => reopened.ref.current?.clearSentText(text, committed?.clientRequestId));
    expect(reopened.input.value).toBe('');
    expect(reopened.send).not.toHaveBeenCalled();
  });

  it('keeps typing updates within the composer while sending the current draft', () => {
    const parentRender = jest.fn();
    const listRender = jest.fn();
    const headerRender = jest.fn();
    const onSendText = jest.fn();
    const composerRef = createRef<ChatComposerHandle>();

    function ListProbe() {
      listRender();
      return <div data-testid="message-list" />;
    }
    function HeaderProbe() {
      headerRender();
      return <div data-testid="message-header" />;
    }
    function ScreenProbe() {
      parentRender();
      return (
        <>
          <ListProbe />
          <ChatComposer
            ref={composerRef}
            onSendText={onSendText}
            placeholder="Message"
            isLoading={false}
            isDisabled={false}
            transcriptionLocale="fr-FR"
            footer={null}
            header={<HeaderProbe />}
          />
        </>
      );
    }

    render(<ScreenProbe />);
    fireEvent.change(screen.getByTestId(TID.Chat.Input), { target: { value: 'Un' } });
    fireEvent.change(screen.getByTestId(TID.Chat.Input), { target: { value: 'Un rêve' } });

    expect((screen.getByTestId(TID.Chat.Input) as HTMLInputElement).value).toBe('Un rêve');
    expect(parentRender).toHaveBeenCalledTimes(1);
    expect(listRender).toHaveBeenCalledTimes(1);
    expect(headerRender).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(onSendText).toHaveBeenCalledWith('Un rêve');

    fireEvent.click(screen.getByTestId('voice-send'));
    expect(onSendText).toHaveBeenLastCalledWith('Dicté');

    act(() => composerRef.current?.clearSentText('Un rêve'));
    expect((screen.getByTestId(TID.Chat.Input) as HTMLInputElement).value).toBe('');
    act(() => composerRef.current?.restoreUnsentText('Un rêve'));
    expect((screen.getByTestId(TID.Chat.Input) as HTMLInputElement).value).toBe('Un rêve');
  });

  it('restores only edited suggestions and sends the original topic once when asked', () => {
    const send = jest.fn();
    const ref = createRef<ChatComposerHandle>();
    const props = {
      onSendText: send, placeholder: 'Message', isLoading: false, isDisabled: false,
      transcriptionLocale: 'fr-FR', footer: null, header: null, draftKey: 'guest:lake',
    };
    const screen1 = render(<ChatComposer {...props} ref={ref} />);
    act(() => ref.current?.prepare({ text: 'Le lac ?', category: 'symbols' }));
    const field = screen.getByTestId(TID.Chat.Input) as HTMLInputElement;
    expect(field.value).toBe('Le lac ?');
    expect(send).not.toHaveBeenCalled();
    screen1.unmount();
    const screen2 = render(<ChatComposer {...props} ref={ref} />);
    act(() => ref.current?.prepare({ text: 'Mes émotions ?', category: 'emotions' }));
    expect((screen.getByTestId(TID.Chat.Input) as HTMLInputElement).value).toBe('Mes émotions ?');
    fireEvent.change(screen.getByTestId(TID.Chat.Input), { target: { value: 'Pourquoi ma peur ?' } });
    screen2.unmount();
    const reopened = render(<ChatComposer {...props} ref={ref} />);
    act(() => ref.current?.prepare({ text: 'Le lac ?', category: 'symbols' }));
    expect((screen.getByTestId(TID.Chat.Input) as HTMLInputElement).value).toBe('Pourquoi ma peur ?');
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('Pourquoi ma peur ?', { text: 'Mes émotions ?', category: 'emotions' });

    act(() => ref.current?.clearSentText('Pourquoi ma peur ?'));
    reopened.unmount();
    render(<ChatComposer {...props} />);
    const empty = screen.getByTestId(TID.Chat.Input) as HTMLInputElement;
    expect(empty.value).toBe('');
    fireEvent.change(empty, { target: { value: 'Une autre question' } });
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(send).toHaveBeenLastCalledWith('Une autre question');
  });

  it('protects typed words from both quick topics and symbol prompts, including after leaving', () => {
    const ref = createRef<ChatComposerHandle>();
    const onPersonalDraftChange = jest.fn();
    const props = {
      onSendText: jest.fn(), placeholder: 'Message', isLoading: false, isDisabled: false,
      transcriptionLocale: 'fr-FR', footer: null, header: null, draftKey: 'guest:protected', onPersonalDraftChange,
    };
    const first = render(<ChatComposer {...props} ref={ref} />);
    const typed = 'Que représente ma maison ?';
    const field = () => screen.getByTestId(TID.Chat.Input) as HTMLInputElement;
    fireEvent.change(field(), { target: { value: typed } });
    expect(onPersonalDraftChange).toHaveBeenLastCalledWith(true);
    act(() => ref.current?.prepare({ text: 'Mes émotions ?', category: 'emotions' }));
    expect(field().value).toBe(typed);
    act(() => ref.current?.prepare({ text: 'Le lac ?' }));
    expect(field().value).toBe(typed);
    first.unmount();
    render(<ChatComposer {...props} ref={ref} />);
    act(() => ref.current?.prepare({ text: 'Le pont ?', category: 'symbols' }));
    expect(field().value).toBe(typed);
    fireEvent.change(field(), { target: { value: '' } });
    expect(onPersonalDraftChange).toHaveBeenLastCalledWith(false);
    act(() => ref.current?.prepare({ text: 'Le lac ?' }));
    expect(field().value).toBe('Le lac ?');
    act(() => ref.current?.prepare({ text: 'Mes émotions ?', category: 'emotions' }));
    expect(field().value).toBe('Mes émotions ?');
    expect(props.onSendText).not.toHaveBeenCalled();
  });

  it('preserves a newer draft when an earlier send is cleared', () => {
    const composerRef = createRef<ChatComposerHandle>();
    render(
      <ChatComposer
        ref={composerRef}
        onSendText={jest.fn()}
        placeholder="Message"
        isLoading={false}
        isDisabled={false}
        transcriptionLocale="fr-FR"
        footer={null}
        header={null}
      />
    );

    fireEvent.change(screen.getByTestId(TID.Chat.Input), { target: { value: 'Premier' } });
    fireEvent.change(screen.getByTestId(TID.Chat.Input), { target: { value: 'Nouveau' } });
    act(() => composerRef.current?.clearSentText('Premier'));

    act(() => composerRef.current?.restoreUnsentText('Premier'));
    expect((screen.getByTestId(TID.Chat.Input) as HTMLInputElement).value).toBe('Nouveau');
  });
});
