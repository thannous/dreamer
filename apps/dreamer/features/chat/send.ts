import { createExternalStore } from '@/apps/dreamer/core/lib/externalStore';
import type { DreamChange } from '@/apps/dreamer/core/dream/utils';
import type { ChatMessage, DreamAnalysis } from '@/apps/dreamer/core/types';

type ReplyRequest = typeof import('@/apps/dreamer/features/analysis/ai').startOrContinueChat;
export type DreamChatSendState =
  | { status: 'idle' }
  | { status: 'sending'; phase: 'syncing' | 'requesting' | 'persisting'; requestId: string }
  | { status: 'sent'; requestId: string }
  | { status: 'failed'; requestId: string; error: unknown };

type Ports = {
  createId: () => string;
  now: () => number;
  getFingerprint: () => Promise<string>;
  syncDream: (dream: DreamAnalysis, userId: string) => Promise<DreamAnalysis>;
  updateDream: (dream: DreamAnalysis, previous?: DreamAnalysis, change?: DreamChange) => Promise<unknown>;
  applyServerDream: (dream: DreamAnalysis, change?: DreamChange) => Promise<unknown>;
  requestReply: ReplyRequest;
};

export type DreamChatSendRequest = {
  dream: DreamAnalysis;
  userId?: string;
  mock: boolean;
  text: string;
  displayText: string;
  language: string;
  requestId: string;
  meta?: ChatMessage['meta'];
  baseMessages: ChatMessage[];
  /** Auto-sync keeps the old conversation visible until the response arrives. */
  onAccepted: (pendingMessages: ChatMessage[] | null) => void;
  onReply: (messages: ChatMessage[], replyId: string) => void;
  onDelta: (text: string) => void;
};

export type DreamChatSendResult =
  | { status: 'sent'; dream: DreamAnalysis; messages: ChatMessage[]; synced: boolean }
  | { status: 'failed'; error: unknown; pendingMessages: ChatMessage[]; syncing: boolean }
  | { status: 'ignored' }
  | { status: 'cancelled' };

const IDLE: DreamChatSendState = { status: 'idle' };

/** A retry replaces its optimistic question and error. The server allowance
 * still applies, even when replacing the last local slot. */
export function chatTurnAllowance(
  messages: ChatMessage[], limit: number | null, serverRemaining: number | null,
  retry?: { clientRequestId?: string; errorId?: string },
) {
  const baseMessages = retry ? messages.filter((message, index) => {
    if (message.id === retry.errorId) return false;
    if (!retry.clientRequestId) return true;
    if (message.role === 'user') {
      const reply = messages[index + 1];
      return message.id !== retry.clientRequestId || (reply?.role === 'model' && !reply.meta?.isError);
    }
    return !message.meta?.isError || messages[index - 1]?.id !== retry.clientRequestId;
  }) : messages;
  const used = baseMessages.filter(message => message.role === 'user').length;
  const remaining = limit === null ? Number.POSITIVE_INFINITY
    : Math.max(0, Math.min(limit - used, serverRemaining ?? Number.POSITIVE_INFINITY));
  return { baseMessages, used, remaining };
}

/** Adds the turn that ends `messages` to the conversation stored now. It can have gained an exchange
 * from another device since the screen was opened: that one is kept, with only this turn added. */
export function withChatTurn(current: ChatMessage[], messages: ChatMessage[]): ChatMessage[] {
  const shown = new Set(messages.map(message => message.id));
  if (current.every(message => shown.has(message.id) || message.meta?.isError)) return messages;
  const [question, reply] = messages.slice(-2);
  const asked = current.findIndex(message => message.id === question.id);
  if (asked < 0) return [...current, question, reply];
  const following = current.slice(asked + 1);
  if (following[0]?.role === 'model') {
    if (!following[0].meta?.isError) return current;
    following.shift();
  }
  return [...current.slice(0, asked + 1), reply, ...following];
}

/** One admitted chat turn: identity, optional sync, reply and durable history. */
export function createDreamChatSend() {
  const { getSnapshot, subscribe, publish } = createExternalStore(IDLE);
  let active: AbortController | null = null;
  return {
    getSnapshot,
    subscribe,
    cancel: () => {
      active?.abort();
      active = null;
      publish(IDLE);
    },
    send: async (request: DreamChatSendRequest, ports: Ports): Promise<DreamChatSendResult> => {
      if (active) return { status: 'ignored' };
      const controller = new AbortController();
      active = controller;
      const current = () => active === controller && !controller.signal.aborted;
      const syncing = Boolean(request.userId && !request.dream.remoteId && !request.mock);
      const phase = (next: 'syncing' | 'requesting' | 'persisting') => {
        publish({ status: 'sending', phase: next, requestId: request.requestId });
      };
      const userMessage: ChatMessage = {
        id: request.requestId, role: 'user', text: request.displayText,
        createdAt: ports.now(), ...(request.meta ? { meta: request.meta } : {}),
      };
      const pendingMessages = [...request.baseMessages, userMessage];
      phase(syncing ? 'syncing' : 'requesting');
      try {
        request.onAccepted(syncing ? null : pendingMessages);
        let dream = request.dream;
        if (syncing) {
          const toSync = dream.clientRequestId ? dream : { ...dream, clientRequestId: ports.createId() };
          if (!dream.clientRequestId) await ports.updateDream(toSync, dream);
          if (!current()) return { status: 'cancelled' };
          const synced = await ports.syncDream(toSync, request.userId!);
          if (!current()) return { status: 'cancelled' };
          await ports.updateDream(synced, toSync);
          if (!current()) return { status: 'cancelled' };
          dream = synced;
        }
        let fingerprint: string | undefined;
        if (!request.userId) {
          // Fingerprinting is best effort; the server remains responsible for admission.
          try { fingerprint = await ports.getFingerprint(); } catch { /* Continue without it. */ }
        }
        if (!current()) return { status: 'cancelled' };
        const guestContext = !request.userId && !dream.remoteId ? {
          transcript: dream.transcript, title: dream.title, interpretation: dream.interpretation,
          shareableQuote: dream.shareableQuote, dreamType: dream.dreamType, theme: dream.theme,
          chatHistory: pendingMessages,
        } : undefined;
        phase('requesting');
        const reply = await ports.requestReply(String(dream.remoteId ?? dream.id), request.text,
          request.language, guestContext, guestContext ? fingerprint : undefined, {
            signal: controller.signal, clientRequestId: request.requestId, messageMeta: request.meta,
            onDelta: text => { if (current()) request.onDelta(text); },
          });
        if (!current()) return { status: 'cancelled' };
        const modelMessage: ChatMessage = {
          id: reply.message?.id ?? ports.createId(), role: 'model', text: reply.text,
          createdAt: ports.now(), ...(reply.message?.parts ? { parts: reply.message.parts } : {}),
        };
        const messages = [...pendingMessages, modelMessage];
        request.onReply(messages, modelMessage.id);
        phase('persisting');
        // Only the turn is written, on the dream as it is now: `dream` is the copy this message left
        // with, and nothing the dream received since may be undone by it.
        const saved = { ...dream, chatHistory: messages };
        const addTurn: DreamChange = current => ({ ...current, chatHistory: withChatTurn(current.chatHistory ?? [], messages) });
        // The server already committed authenticated turns atomically. Cache them
        // without issuing a redundant full-dream mutation that could race revisions.
        if (request.userId && !request.mock) await ports.applyServerDream(saved, addTurn);
        else await ports.updateDream(saved, undefined, addTurn);
        if (!current()) return { status: 'cancelled' };
        publish({ status: 'sent', requestId: request.requestId });
        return { status: 'sent', dream, messages, synced: syncing };
      } catch (error) {
        if (!current()) return { status: 'cancelled' };
        publish({ status: 'failed', requestId: request.requestId, error });
        return { status: 'failed', error, pendingMessages, syncing };
      } finally {
        if (active === controller) active = null;
      }
    },
  };
}
