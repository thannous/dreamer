import { clearUnsentDrafts, confirmedChatDraft, getChatDraft, getUnsentDraft, setUnsentDraft } from '../unsentDrafts';

describe('unsent chat drafts', () => {
  beforeEach(() => clearUnsentDrafts());

  it('keeps each draft under its own account and dream', () => {
    setUnsentDraft('user-1:client:dream-a', 'Pourquoi cette porte bleue ?', { text: 'La porte ?', category: 'symbols' });
    expect(getChatDraft('user-1:client:dream-a').suggestion?.category).toBe('symbols');
    setUnsentDraft('user-2:client:dream-a', 'Une autre question');
    expect(getUnsentDraft('user-1:client:dream-a')?.text).toBe('Pourquoi cette porte bleue ?');
    expect(getUnsentDraft('user-2:client:dream-a')?.text).toBe('Une autre question');
    expect(getUnsentDraft('user-1:client:dream-b')).toBeUndefined();
  });

  it('forgets a draft emptied by the dreamer', () => {
    setUnsentDraft('guest:client:dream-a', 'brouillon');
    setUnsentDraft('guest:client:dream-a', '');
    expect(getUnsentDraft('guest:client:dream-a')).toBeUndefined();
  });

  it('reconciles only a committed question and answer with the same request id', () => {
    const key = 'user-1:client:dream-a';
    const question = { role: 'user' as const, id: 'turn-one', text: 'What else?' };
    const answer = { role: 'model' as const, id: 'reply-one', text: 'The moon.' };
    setUnsentDraft(key, question.text, undefined, question.id);
    expect(confirmedChatDraft(key, undefined)).toBeUndefined();
    expect(confirmedChatDraft(key, [question])).toBeUndefined();
    expect(confirmedChatDraft(key, [question, { ...answer, meta: { isError: true } }])).toBeUndefined();
    expect(confirmedChatDraft(key, [{ ...question, id: 'older' }, answer])).toBeUndefined();
    expect(confirmedChatDraft('user-2:client:dream-a', [question, answer])).toBeUndefined();
    expect(confirmedChatDraft(key, [question, answer])).toEqual(getChatDraft(key));
    setUnsentDraft(key, 'An edited question');
    expect(confirmedChatDraft(key, [question, answer])).toBeUndefined();
  });

  it('clears every draft at once', () => {
    setUnsentDraft('user-1:client:dream-a', 'brouillon');
    setUnsentDraft('guest:client:dream-b', 'autre');
    clearUnsentDrafts();
    expect(getUnsentDraft('user-1:client:dream-a')).toBeUndefined();
    expect(getUnsentDraft('guest:client:dream-b')).toBeUndefined();
  });
});
