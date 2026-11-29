/* @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCaptureConversation } from '../useCaptureConversation';
import { requestCaptureQuestion } from '@/apps/dreamer/features/capture/conversation/api';
import { hasAiConsent } from '@/apps/dreamer/core/lib/aiConsent';
jest.mock('@/apps/dreamer/features/capture/conversation/api', () => ({ requestCaptureQuestion: jest.fn() }));
jest.mock('@/apps/dreamer/core/lib/aiConsent', () => ({ hasAiConsent: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const request = jest.mocked(requestCaptureQuestion);
const consent = jest.mocked(hasAiConsent);
const t = () => 'De quoi d’autre te souviens-tu ?';
beforeEach(async () => {
  await AsyncStorage.clear();
  request.mockReset();
  consent.mockReset();
  consent.mockResolvedValue(true);
});

it('requests a grounded question once per completed transcript revision', async () => {
  request.mockResolvedValue({ question: 'Que voyais-tu dans ce jardin ?', done: false });
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  await act(async () => { await result.current.ask('Un jardin.'); });
  await act(async () => { await result.current.ask('Un jardin.'); });
  expect(request).toHaveBeenCalledTimes(1);
  expect(result.current.question).toBe('Que voyais-tu dans ce jardin ?');
  await act(async () => { await result.current.ask('Un jardin. Une porte ouverte.'); });
  expect(request.mock.calls[1][2]).toEqual(['Que voyais-tu dans ce jardin ?']);
});

it('shows the answered question again when the capture reopens, without a new request', async () => {
  request.mockResolvedValue({ question: 'Que voyais-tu dans ce jardin ?', done: false });
  const first = renderHook(() => useCaptureConversation({ language: 'fr', t, scope: 'guest' }));
  await act(async () => { await first.result.current.ask('Un jardin.'); });
  first.unmount();
  // Reopened: the same draft keeps its question; a different draft or account asks again.
  const reopened = renderHook(() => useCaptureConversation({ language: 'fr', t, scope: 'guest' }));
  await act(async () => { await reopened.result.current.ask('Un jardin.'); });
  expect(request).toHaveBeenCalledTimes(1);
  expect(reopened.result.current).toMatchObject({ question: 'Que voyais-tu dans ce jardin ?', loading: false });
  const other = renderHook(() => useCaptureConversation({ language: 'fr', t, scope: 'account' }));
  await act(async () => { await other.result.current.ask('Un jardin.'); });
  expect(request).toHaveBeenCalledTimes(2);
});

it('keeps no dream text on the device and forgets the question when the draft ends', async () => {
  request.mockResolvedValue({ question: 'Que voyais-tu dans ce jardin ?', done: false });
  const first = renderHook(() => useCaptureConversation({ language: 'fr', t, scope: 'guest' }));
  await act(async () => { await first.result.current.ask('Chez mon ex, un jardin.'); });
  const stored = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  expect(stored.length).toBe(1);
  expect(JSON.stringify(stored)).not.toContain('Chez mon ex');
  // Cleared, saved or discarded: the next draft with the same text asks again.
  await act(async () => { first.result.current.discard(); await Promise.resolve(); });
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
  first.unmount();
  const reopened = renderHook(() => useCaptureConversation({ language: 'fr', t, scope: 'guest' }));
  await act(async () => { await reopened.result.current.ask('Chez mon ex, un jardin.'); });
  expect(request).toHaveBeenCalledTimes(2);
});

it('asks again on the next visit after a network failure', async () => {
  request.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ question: 'Et ensuite ?', done: false });
  const first = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  await act(async () => { await first.result.current.ask('Un jardin.'); });
  first.unmount();
  const reopened = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  await act(async () => { await reopened.result.current.ask('Un jardin.'); });
  expect(request).toHaveBeenCalledTimes(2);
  expect(reopened.result.current.question).toBe('Et ensuite ?');
});

it('keeps capture usable with an explicitly general question on network failure', async () => {
  request.mockRejectedValue(new Error('offline'));
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  await act(async () => { await result.current.ask('Un jardin.'); });
  expect(result.current).toMatchObject({ question: t(), loading: false, unavailable: true });
});

it('discards a stale question after the draft is cleared', async () => {
  let resolve!: (value: { question: string; done: boolean }) => void;
  request.mockImplementation(() => new Promise(r => { resolve = r; }));
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  let pending!: ReturnType<typeof result.current.ask>;
  await act(async () => { pending = result.current.ask('Ancien rêve'); await Promise.resolve(); });
  act(() => result.current.reset());
  await act(async () => { resolve({ question: 'Ancienne question ?', done: false }); await pending; });
  expect(result.current).toMatchObject({ question: null, loading: false, done: false });
});

it('ends the conversation when the provider has no useful further question', async () => {
  request.mockResolvedValue({ question: null, done: true });
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  await act(async () => { await result.current.ask('Je ne me souviens plus.'); });
  expect(result.current).toMatchObject({ question: null, done: true, unavailable: false });
});

it('stops after three questions and discards a response when the account scope changes', async () => {
  request.mockResolvedValue({ question: 'Une question ?', done: false });
  const { result, rerender } = renderHook(({ scope }) => useCaptureConversation({ language: 'fr', t, scope }), { initialProps: { scope: 'guest' } });
  for (let revision = 0; revision < 4; revision++) {
    await act(async () => { await result.current.ask(`Récit ${revision}`); });
  }
  expect(request).toHaveBeenCalledTimes(3);
  expect(result.current.done).toBe(true);
  rerender({ scope: 'user-one' });
  let resolve!: (value: { question: string; done: boolean }) => void;
  request.mockImplementation(() => new Promise(r => { resolve = r; }));
  let pending!: ReturnType<typeof result.current.ask>;
  await act(async () => { pending = result.current.ask('Un autre rêve'); await Promise.resolve(); });
  const signal = request.mock.calls.at(-1)![3];
  rerender({ scope: 'user-two' });
  expect(signal?.aborted).toBe(true);
  await act(async () => { resolve({ question: 'Ancienne question ?', done: false }); await pending; });
  expect(result.current.question).toBeNull();
});

it('does not restart the three-question allowance on a restored draft', async () => {
  const translate = (key: string) => key === 'recording.conversation.question_label' ? 'Question :' : 'Autre chose ?';
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t: translate }));
  await act(async () => { await result.current.ask('Une plage.\nQuestion : Un ?\nRéponse : oui\nQuestion : Deux ?\nRéponse : non\nQuestion : Trois ?\nRéponse : peut-être'); });
  expect(request).not.toHaveBeenCalled();
  expect(result.current.done).toBe(true);
});

it('invalidates an edited question without requesting another and retains the question budget', async () => {
  request.mockResolvedValue({ question: 'Que cherchais-tu ?', done: false });
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  await act(async () => { await result.current.ask('Je cherchais.'); });
  act(() => result.current.invalidateSource('Je cherchais.'));
  expect(result.current).toMatchObject({ question: null, needsDecision: true, loading: false });
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => { await result.current.ask('Je cherchais une valise.'); });
  expect(request.mock.calls[1][2]).toEqual(['Que cherchais-tu ?']);
  expect(result.current.needsDecision).toBe(false);
  await act(async () => { await result.current.ask('Une valise rouge.'); });
  act(() => result.current.invalidateSource('Une valise rouge.'));
  expect(result.current).toMatchObject({ question: null, done: true, needsDecision: false });
  await act(async () => { await result.current.ask('Une valise bleue.'); });
  expect(request).toHaveBeenCalledTimes(3);
});

it('preserves an early finished state after editing and never asks again', async () => {
  request.mockResolvedValue({ question: null, done: true });
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  await act(async () => { await result.current.ask('Une image.'); });
  act(() => result.current.invalidateSource('Une image.'));
  await act(async () => { await result.current.ask('Une image bleue.'); });
  expect(result.current).toMatchObject({ done: true, needsDecision: false, question: null });
  expect(request).toHaveBeenCalledTimes(1);
});

it('discards a pending question when its source is edited', async () => {
  let resolve!: (value: { question: string; done: boolean }) => void;
  request.mockImplementation(() => new Promise(r => { resolve = r; }));
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  let pending!: ReturnType<typeof result.current.ask>;
  await act(async () => { pending = result.current.ask('Je cherchais.'); await Promise.resolve(); });
  act(() => result.current.invalidateSource('Je cherchais.'));
  expect(request.mock.calls[0][3]?.aborted).toBe(true);
  await act(async () => { resolve({ question: 'Que cherchais-tu ?', done: false }); await pending; });
  expect(result.current).toMatchObject({ question: null, needsDecision: true, loading: false });
});

it('never sends the transcript to the provider before AI consent and asks a local question instead', async () => {
  consent.mockResolvedValue(false);
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  await act(async () => { await result.current.ask('Un jardin.'); });
  expect(request).not.toHaveBeenCalled();
  // Revised 2026-10-19 (was unavailable: true): guests are now asked for consent too, and a
  // capture before that choice must not read as an outage.
  expect(result.current).toMatchObject({ question: t(), loading: false, unavailable: false, done: false });
  await act(async () => { await result.current.ask('Un jardin. Une porte.'); });
  expect(request).not.toHaveBeenCalled();
  consent.mockResolvedValue(true);
  request.mockResolvedValue({ question: 'Où menait la porte ?', done: false });
  await act(async () => { await result.current.ask('Un jardin. Une porte. Un couloir.'); });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][2]).toEqual([t(), t()]);
});

it('drops a local question when the draft is cleared during the consent check', async () => {
  let resolveConsent!: (value: boolean) => void;
  consent.mockImplementation(() => new Promise(r => { resolveConsent = r; }));
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t }));
  let pending!: ReturnType<typeof result.current.ask>;
  // Let the saved-question lookup finish so the request is waiting on consent.
  await act(async () => { pending = result.current.ask('Ancien rêve'); });
  expect(consent).toHaveBeenCalled();
  act(() => result.current.reset());
  await act(async () => { resolveConsent(true); await pending; });
  expect(request).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({ question: null, loading: false });
});

it('asks for AI consent once when the first question is due, then personalizes', async () => {
  consent.mockResolvedValue(false);
  const requestConsent = jest.fn(async () => true);
  request.mockResolvedValue({ question: 'Et ce jardin, il ressemblait à quoi ?', done: false });
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t, requestConsent }));
  await act(async () => { await result.current.ask('Un jardin.'); });
  expect(requestConsent).toHaveBeenCalledTimes(1);
  expect(result.current.question).toBe('Et ce jardin, il ressemblait à quoi ?');
});

it('keeps general questions without asking again after consent is declined', async () => {
  consent.mockResolvedValue(false);
  const requestConsent = jest.fn(async () => false);
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t, requestConsent }));
  await act(async () => { await result.current.ask('Un jardin.'); });
  await act(async () => { await result.current.ask('Un jardin. Une porte.'); });
  expect(requestConsent).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({ question: t(), unavailable: false });
});

it('asks again instead of sending when consent granted earlier in the capture is withdrawn in Settings', async () => {
  consent.mockResolvedValue(false);
  const requestConsent = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  request.mockResolvedValue({ question: 'Et ce jardin, il ressemblait à quoi ?', done: false });
  const { result } = renderHook(() => useCaptureConversation({ language: 'fr', t, requestConsent }));
  await act(async () => { await result.current.ask('Un jardin.'); });
  expect(request).toHaveBeenCalledTimes(1);
  // The grant is withdrawn while the same capture continues: hasAiConsent stays false.
  await act(async () => { await result.current.ask('Un jardin. Une porte.'); });
  expect(requestConsent).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledTimes(1);
  expect(result.current).toMatchObject({ question: t(), unavailable: false });
});
