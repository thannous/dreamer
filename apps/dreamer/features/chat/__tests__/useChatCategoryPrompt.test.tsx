/** @jest-environment jsdom */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from '@jest/globals';
import { useChatCategoryPrompt, type CategoryPrompt } from '../useChatCategoryPrompt';

const prompt: CategoryPrompt = { text: 'What does the lake mean?', category: 'symbols' };

describe('local category draft', () => {
  afterEach(cleanup);

  it('keeps a personal draft on entry instead of replacing it with a suggestion', () => {
    const { result } = renderHook(() => useChatCategoryPrompt({ text: 'My own question' }, prompt));
    expect(result.current.text).toBe('My own question');
    expect(result.current.category).toBeUndefined();
  });

  it('retains the angle when edited, even after a quota or history refresh, and clears it after sending', () => {
    const { result, rerender } = renderHook(() => useChatCategoryPrompt(undefined, prompt));
    expect(result.current.suggested).toBe(true);
    act(() => result.current.changeText('What does the boat mean?'));
    rerender();
    expect(result.current.text).toBe('What does the boat mean?');
    expect(result.current.category).toBe('symbols');
    expect(result.current.suggested).toBeFalsy();
    act(() => result.current.clearSentText(result.current.text));
    rerender();
    expect(result.current.text).toBe('');
    expect(result.current.category).toBeUndefined();
  });

  it('forgets the angle when the suggestion is deleted and allows a different quick topic', () => {
    const { result } = renderHook(() => useChatCategoryPrompt(undefined, prompt));
    act(() => result.current.changeText(''));
    act(() => result.current.changeText('Unrelated question'));
    expect(result.current.category).toBeUndefined();
    act(() => result.current.prepareText('How did I feel?', 'emotions'));
    expect(result.current.text).toBe('Unrelated question');
    expect(result.current.category).toBeUndefined();
    act(() => result.current.changeText(''));
    act(() => result.current.prepareText('How did I feel?', 'emotions'));
    expect(result.current.category).toBe('emotions');
  });
});
