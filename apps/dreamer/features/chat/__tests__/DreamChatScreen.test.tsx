/** @jest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { Alert } from 'react-native';

import type { ChatMessage, DreamAnalysis } from '@/apps/dreamer/core/types';
import { HttpError } from '@/shared/network/http';
import { TID } from '@/shared/platform/testIDs';
import { clearUnsentDrafts } from '../unsentDrafts';

type AnyFunction = (...args: any[]) => any;
const typedJestFn = <T extends AnyFunction>() => jest.fn() as jest.MockedFunction<T>;
type Reply = { text: string };
type MockComposerRoot = {
  value: string; onChangeText: (text: string) => void; onSend: () => void; isDisabled: boolean;
  testID: string; sendTestID: string; children: React.ReactNode;
};
const mockT = (key: string) => key;
const mockRouter = { push: jest.fn(), setParams: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
let mockRoute: { id: string; remoteId?: string; clientRequestId?: string };
let mockUser: { id: string } | null;
let mockDream: DreamAnalysis;
let mockOnline: boolean;
let mockQuota: { quotaStatus: unknown; tier: string };
const mockQuotaRead = jest.fn(() => new Promise<boolean>(() => {}));
const mockInvalidate = jest.fn();
const mockRequestReply = typedJestFn<(...args: unknown[]) => Promise<Reply>>();
const mockSyncDream = typedJestFn<(dream: DreamAnalysis) => Promise<DreamAnalysis>>();
const mockUpdateDream = jest.fn(async (next: DreamAnalysis) => { mockDream = next; });
let mockComposerUnmounts: number;
let mockWindow = { width: 400, height: 800 };

jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: mockOnline, isInternetReachable: mockOnline }) }));
jest.mock('expo-router', () => ({
  router: mockRouter, useIsFocused: () => true, useLocalSearchParams: () => ({ ...mockRoute }),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('react-native-gesture-handler', () => ({ Pressable: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/shared/network/supabase', () => ({ supabase: {} }));
jest.mock('@/shared/auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/shared/auth/deviceFingerprint', () => ({ getDeviceFingerprint: async () => 'device' }));
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => ({ dreams: [mockDream] }),
  useDreamsActions: () => ({ updateDream: mockUpdateDream, applyServerDreamState: mockUpdateDream }),
}));
jest.mock('@/apps/dreamer/features/journal/remote/supabaseDreamService', () => ({
  createDreamInSupabase: (dream: DreamAnalysis) => mockSyncDream(dream),
}));
jest.mock('@/apps/dreamer/features/analysis/ai', () => ({
  startOrContinueChat: (...args: unknown[]) => mockRequestReply(...args),
}));
jest.mock('@/apps/dreamer/features/journal/media/useDreamMedia', () => ({ useDreamMedia: () => ({}) }));
jest.mock('@/shared/i18n/LanguageContext', () => ({ useLanguage: () => ({ language: 'en' }) }));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: mockT }) }));
jest.mock('@/shared/design/ThemeContext', () => {
  const { DarkTheme } = require('@/shared/design/journalTheme');
  return { useTheme: () => ({ colors: DarkTheme, mode: 'dark', shadows: { lg: {} } }) };
});
jest.mock('@/shared/design/ContentWindowContext', () => ({ useContentWindow: () => mockWindow }));
jest.mock('@/shared/ui/DreamerBackground', () => ({ DreamerArtworkWindow: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/apps/dreamer/core/ui/GlassCard', () => ({ FlatGlassCard: () => null }));
jest.mock('@/apps/dreamer/core/lib/aiConsent', () => ({ requestAiConsent: async () => true }));
jest.mock('@/apps/dreamer/core/authReturnRoutes', () => ({ dreamAuthReturnDestination: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/SignInToOpenDream', () => ({ SignInToOpenDream: () => null }));
jest.mock('@/apps/dreamer/features/chat/ChatContext', () => ({
  ChatProvider: ({ children }: { children: React.ReactNode }) => children,
  useKeyboardStateContext: () => ({ isKeyboardVisible: { get: () => false } }),
}));
jest.mock('@/apps/dreamer/features/quota/service', () => ({ quotaService: { invalidate: mockInvalidate } }));
jest.mock('@/apps/dreamer/features/quota/providers/GuestAnalysisCounter', () => ({ incrementLocalExplorationCount: async () => 1 }));
jest.mock('@/apps/dreamer/features/quota/providers/MockQuotaEventStore', () => ({ markMockExploration: async () => 1 }));
jest.mock('@/apps/dreamer/features/quota/useQuota', () => ({
  useQuota: () => ({ ...mockQuota, canExplore: mockQuotaRead, canChat: mockQuotaRead }),
}));
jest.mock('@/apps/dreamer/features/chat/ui/ChatTopBar', () => ({ ChatTopBar: () => null }));
jest.mock('@/apps/dreamer/features/chat/ui/ChatDreamPage', () => ({ ChatDreamPage: () => <div data-testid="dream-page" /> }));
jest.mock('@/apps/dreamer/features/chat/ui/Exploration360Panel', () => ({ Exploration360Panel: () => null }));
jest.mock('@/apps/dreamer/features/chat/ui/ReplyChoices', () => ({ ReplyChoices: () => null }));
jest.mock('@/apps/dreamer/features/chat/ui/SuggestionNote', () => ({ SuggestionNote: () => null }));
jest.mock('@/apps/dreamer/features/chat/ui/MessagesList', () => ({
  LoadingIndicator: ({ visible }: { visible: boolean }) => (visible ? <div data-testid="thinking" /> : null),
  MessagesList: ({ messages, onRetryMessage }: { messages: ChatMessage[]; onRetryMessage: (message: ChatMessage) => void }) => (
    <ul>
      {messages.map((message) => (
        <li key={message.id} data-testid={`${message.role}-message`}>
          {message.text}
          {message.meta?.retry ? <button data-testid="retry" onClick={() => onRetryMessage(message)} /> : null}
        </li>
      ))}
    </ul>
  ),
}));
jest.mock('@/apps/dreamer/features/chat/ui/Composer', () => {
  const ReactActual = jest.requireActual('react') as typeof React;
  const Context = ReactActual.createContext<MockComposerRoot | null>(null);
  const PassThrough = ({ children }: { children: React.ReactNode }) => <div>{children}</div>;
  return {
    Composer: {
      Root: (props: MockComposerRoot) => {
        ReactActual.useEffect(() => () => { mockComposerUnmounts += 1; }, []);
        return <Context.Provider value={props}>{props.children}</Context.Provider>;
      },
      Header: PassThrough,
      Body: PassThrough,
      Footer: PassThrough,
      Input: () => {
        const root = ReactActual.useContext(Context)!;
        return <textarea data-testid={root.testID} value={root.value} disabled={root.isDisabled}
          onChange={(event) => root.onChangeText(event.currentTarget.value)} />;
      },
      MicButton: () => null,
      SendButton: () => {
        const root = ReactActual.useContext(Context)!;
        return <button data-testid={root.sendTestID} onClick={() => root.onSend()} />;
      },
    },
  };
});

const { DreamChatScreen } = require('../DreamChatScreen');

const quotaStatus = (used: number, limit: number | null = 10) => ({
  usage: { messages: { used, limit, remaining: limit === null ? null : limit - used } },
});
const refusal = (body: Record<string, unknown>) =>
  new HttpError({ status: 429, statusText: 'Too Many Requests', url: 'https://example.com/chat', bodyText: JSON.stringify(body), body });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

const composer = () => screen.getByTestId(TID.Chat.Input) as HTMLTextAreaElement;
const sent = () => screen.queryAllByTestId('user-message').map((node) => node.textContent);
const replies = () => screen.queryAllByTestId('model-message').map((node) => node.textContent);
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const type = (text: string) => fireEvent.change(composer(), { target: { value: text } });
const send = async (text: string) => {
  type(text);
  fireEvent.click(screen.getByTestId(TID.Chat.Send));
  await settle();
};

describe('DreamChatScreen', () => {
  let alert: jest.SpiedFunction<typeof Alert.alert>;

  beforeEach(() => {
    jest.clearAllMocks();
    clearUnsentDrafts();
    mockComposerUnmounts = 0;
    mockRoute = { id: '1', remoteId: '11' };
    mockUser = { id: 'u1' };
    mockOnline = true;
    mockQuota = { quotaStatus: null, tier: 'free' };
    mockDream = {
      id: 1, remoteId: 11, clientRequestId: 'capture-1', title: 'The tide', transcript: 'x', interpretation: '',
      shareableQuote: '', dreamType: '', theme: 'surreal', imageUrl: '', chatHistory: [], isAnalyzed: true, analysisStatus: 'done',
    } as unknown as DreamAnalysis;
    mockRequestReply.mockResolvedValue({ text: 'The reply' });
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  it('opens on the conversation while the allowance is still unknown', () => {
    render(<DreamChatScreen />);

    expect(composer().disabled).toBe(false);
    expect(replies()).toEqual(['dream_chat.initial_greeting']);
    expect(mockQuotaRead).not.toHaveBeenCalled();
  });

  it('shows a sent message and asks for its reply without a quota request first', async () => {
    const reply = deferred<Reply>();
    mockRequestReply.mockReturnValue(reply.promise);
    render(<DreamChatScreen />);

    await send('Why the tide?');

    expect(sent()).toEqual(['Why the tide?']);
    expect(composer().value).toBe('');
    expect(mockRequestReply).toHaveBeenCalledTimes(1);
    expect(mockQuotaRead).not.toHaveBeenCalled();

    await act(async () => { reply.resolve({ text: 'Because it returns.' }); });
    expect(replies()).toEqual(['dream_chat.initial_greeting', 'Because it returns.']);
    expect(composer().value).toBe('');
  });

  it('keeps the open conversation when its dream or its account object is replaced', async () => {
    const reply = deferred<Reply>();
    mockRequestReply.mockReturnValue(reply.promise);
    const view = render(<DreamChatScreen />);
    await send('Why the tide?');

    mockDream = { ...mockDream, imageUrl: 'https://example.com/tide.jpg' };
    mockUser = { id: 'u1' };
    view.rerender(<DreamChatScreen />);

    expect(sent()).toEqual(['Why the tide?']);
    expect(mockComposerUnmounts).toBe(0);
    await act(async () => { reply.resolve({ text: 'Because it returns.' }); });
    expect(replies()).toContain('Because it returns.');
  });

  it('stays the same conversation when its first reply also syncs the dream', async () => {
    mockRoute = { id: '1', clientRequestId: 'capture-1' };
    mockDream = { ...mockDream, remoteId: undefined };
    // The server's row has an id of its own: the date it was created there.
    mockSyncDream.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream, id: 1_000, remoteId: 11 }));
    mockRouter.setParams.mockImplementation((params: object) => { mockRoute = { ...mockRoute, ...params }; });
    const view = render(<DreamChatScreen />);

    await send('Why the tide?');
    view.rerender(<DreamChatScreen />);

    expect(mockRoute).toEqual({ id: '1', remoteId: '11', clientRequestId: 'capture-1' });
    expect(sent()).toEqual(['Why the tide?']);
    expect(replies()).toContain('The reply');
    expect(mockComposerUnmounts).toBe(0);
  });

  it('leaves an open conversation in place when its dream syncs in the background', () => {
    mockRoute = { id: '1', clientRequestId: 'capture-1' };
    mockDream = { ...mockDream, remoteId: undefined };
    const view = render(<DreamChatScreen />);
    const greeting = screen.getByTestId('model-message');

    mockDream = { ...mockDream, remoteId: 11 };
    view.rerender(<DreamChatScreen />);

    expect(screen.getByTestId('model-message')).toBe(greeting);
    expect(mockComposerUnmounts).toBe(0);
  });

  it('keeps the conversation in place when a tablet turns and the dream gets its own page', () => {
    mockWindow = { width: 834, height: 1210 };
    const view = render(<DreamChatScreen />);
    const greeting = screen.getByTestId('model-message');
    expect(screen.queryByTestId('dream-page')).toBeNull();

    mockWindow = { width: 1210, height: 834 };
    view.rerender(<DreamChatScreen />);

    expect(screen.getByTestId('dream-page')).toBeTruthy();
    expect(screen.getByTestId('model-message')).toBe(greeting);
    expect(mockComposerUnmounts).toBe(0);
    mockWindow = { width: 400, height: 800 };
  });

  it('does not carry a conversation over to another dream or another account', async () => {
    const view = render(<DreamChatScreen />);
    type('Unsent words');

    mockRoute = { id: '2', remoteId: '22' };
    mockDream = { ...mockDream, id: 2, remoteId: 22, clientRequestId: 'capture-2' };
    view.rerender(<DreamChatScreen />);
    expect(mockComposerUnmounts).toBe(1);
    expect(composer().value).toBe('');

    mockUser = { id: 'u2' };
    view.rerender(<DreamChatScreen />);
    expect(mockComposerUnmounts).toBe(2);
  });

  it('gives back the text the server refused, with the offer and the limit card', async () => {
    mockQuota.quotaStatus = quotaStatus(9);
    mockRequestReply.mockRejectedValue(refusal({ error: 'QUOTA_MESSAGE_LIMIT_REACHED', usage: { messages: { used: 10, limit: 10 } } }));
    const view = render(<DreamChatScreen />);

    await send('One more question');

    expect(sent()).toEqual([]);
    expect(replies()).toEqual(['dream_chat.initial_greeting']);
    expect(composer().value).toBe('One more question');
    expect(mockInvalidate).toHaveBeenCalledWith(mockUser);
    const actions = alert.mock.calls[0][2]!;
    expect(alert).toHaveBeenCalledTimes(1);
    expect(actions.map(({ text }) => text)).toEqual(['common.ok', 'dream_chat.limit_cta_free']);
    actions[1].onPress!();
    expect(mockRouter.push).toHaveBeenCalledWith(expect.anything());

    mockQuota = { quotaStatus: quotaStatus(10), tier: 'free' };
    view.rerender(<DreamChatScreen />);
    expect(screen.getByText('dream_chat.limit_free.title')).toBeTruthy();
    expect(composer().value).toBe('One more question');
    expect(composer().disabled).toBe(true);

    mockQuota = { quotaStatus: quotaStatus(10, null), tier: 'plus' };
    mockRequestReply.mockResolvedValue({ text: 'The reply' });
    view.rerender(<DreamChatScreen />);
    fireEvent.click(screen.getByTestId(TID.Chat.Send));
    await settle();
    expect(sent()).toEqual(['One more question']);
    expect(composer().value).toBe('');
  });

  it('tells the limit, not a sync failure, when a dream synced for its first message is refused', async () => {
    mockRoute = { id: '1' };
    mockDream = { ...mockDream, remoteId: undefined };
    mockSyncDream.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream, remoteId: 11 }));
    mockRequestReply.mockRejectedValue(refusal({ error: 'QUOTA_MESSAGE_LIMIT_REACHED' }));
    render(<DreamChatScreen />);

    await send('First question');

    expect(alert.mock.calls.map(([title]) => title)).toEqual(['dream_chat.limit_free.title']);
    expect(composer().value).toBe('First question');
  });

  it('sends the same message again after a failure, and again after a refusal of that retry', async () => {
    mockRequestReply.mockRejectedValueOnce(new Error('Network request failed'));
    render(<DreamChatScreen />);
    await send('Why the tide?');
    expect(sent()).toEqual(['Why the tide?']);

    mockRequestReply.mockRejectedValueOnce(refusal({ error: 'QUOTA_MESSAGE_LIMIT_REACHED', code: 'QUOTA_MESSAGE_LIMIT_REACHED' }));
    fireEvent.click(screen.getByTestId('retry'));
    await settle();
    expect(sent()).toEqual(['Why the tide?']);
    expect(alert).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('retry'));
    await settle();
    expect(sent()).toEqual(['Why the tide?']);
    expect(replies()).toEqual(['dream_chat.initial_greeting', 'The reply']);
    const requestIds = mockRequestReply.mock.calls.map((call: unknown[]) => (call[5] as { clientRequestId: string }).clientRequestId);
    expect(new Set(requestIds).size).toBe(1);
  });

  it('shows the existing limit page when the server refuses to open the exploration, and keeps the text', async () => {
    mockRequestReply.mockRejectedValue(refusal({ error: 'Exploration limit reached', code: 'QUOTA_EXPLORATION_LIMIT_REACHED' }));
    const view = render(<DreamChatScreen />);

    await send('First question');
    expect(screen.getByText('dream_chat.exploration_limit.title')).toBeTruthy();
    expect(mockInvalidate).toHaveBeenCalledWith(mockUser);

    mockQuota = { quotaStatus: quotaStatus(0, null), tier: 'plus' };
    view.rerender(<DreamChatScreen />);
    expect(screen.queryByText('dream_chat.exploration_limit.title')).toBeNull();
    expect(composer().value).toBe('First question');
  });

  it.each([
    ['synced', 11],
    ['not synced yet', undefined],
  ])('explains a refused exploration inside a conversation already begun on a dream %s', async (_case: string, remoteId: number | undefined) => {
    mockRoute = { id: '1' };
    mockSyncDream.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream, remoteId: 11 }));
    mockDream = {
      ...mockDream, remoteId,
      chatHistory: [{ id: 'q', role: 'user', text: 'Earlier question' }, { id: 'a', role: 'model', text: 'Earlier reply' }],
    } as DreamAnalysis;
    mockRequestReply.mockRejectedValue(refusal({ error: 'Exploration limit reached', code: 'QUOTA_EXPLORATION_LIMIT_REACHED' }));
    render(<DreamChatScreen />);

    await send('One more question');

    expect(replies()[0]).toBe('Earlier reply');
    expect(replies()[1]).toMatch(/exploration limit/);
    expect(alert).not.toHaveBeenCalled();
    expect(composer().value).toBe('One more question');
  });

  it('tells an offline guest about the connection, never about a limit', async () => {
    mockUser = null;
    mockOnline = false;
    mockRoute = { id: '1' };
    mockDream = { ...mockDream, remoteId: undefined };
    mockQuota = { quotaStatus: null, tier: 'guest' };
    render(<DreamChatScreen />);
    expect(screen.queryByText('dream_chat.exploration_limit.title')).toBeNull();

    await send('Why the tide?');

    expect(alert.mock.calls.map(([, body]) => body)).toEqual(['error.network']);
    expect(composer().value).toBe('Why the tide?');
    expect(mockRequestReply).not.toHaveBeenCalled();
  });
});
