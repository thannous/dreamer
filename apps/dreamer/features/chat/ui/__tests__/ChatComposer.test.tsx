/* @jest-environment jsdom */

import React, { createRef } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { ChatComposer, type ChatComposerHandle } from '@/apps/dreamer/features/chat/ui/ChatComposer';
import { TID } from '@/shared/platform/testIDs';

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
        <input
          data-testid={testID}
          value={value}
          onChange={(event) => onChangeText(event.currentTarget.value)}
        />
        <button data-testid={sendTestID} onClick={() => onSend()} />
        <button data-testid="voice-send" onClick={() => onSend('  Dicté  ')} />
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

describe('ChatComposer', () => {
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
    const screen1 = render(<ChatComposer {...props} initialPrompt={{ text: 'Le lac ?', category: 'symbols' }} />);
    const field = screen.getByTestId(TID.Chat.Input) as HTMLInputElement;
    expect(field.value).toBe('Le lac ?');
    expect(send).not.toHaveBeenCalled();
    screen1.unmount();
    const screen2 = render(<ChatComposer {...props} initialPrompt={{ text: 'Mes émotions ?', category: 'emotions' }} />);
    expect((screen.getByTestId(TID.Chat.Input) as HTMLInputElement).value).toBe('Mes émotions ?');
    fireEvent.change(screen.getByTestId(TID.Chat.Input), { target: { value: 'Pourquoi ma peur ?' } });
    screen2.unmount();
    const reopened = render(<ChatComposer {...props} ref={ref} initialPrompt={{ text: 'Le lac ?', category: 'symbols' }} />);
    expect((screen.getByTestId(TID.Chat.Input) as HTMLInputElement).value).toBe('Pourquoi ma peur ?');
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('Pourquoi ma peur ?', 'emotions');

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
    act(() => ref.current?.prepareText('Mes émotions ?', 'emotions'));
    expect(field().value).toBe(typed);
    act(() => ref.current?.prepareText('Le lac ?'));
    expect(field().value).toBe(typed);
    first.unmount();
    render(<ChatComposer {...props} ref={ref} initialPrompt={{ text: 'Le pont ?', category: 'symbols' }} />);
    expect(field().value).toBe(typed);
    fireEvent.change(field(), { target: { value: '' } });
    expect(onPersonalDraftChange).toHaveBeenLastCalledWith(false);
    act(() => ref.current?.prepareText('Le lac ?'));
    expect(field().value).toBe('Le lac ?');
    act(() => ref.current?.prepareText('Mes émotions ?', 'emotions'));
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
