/** @jest-environment jsdom */
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { useChatCategoryPrompt } from '../useChatCategoryPrompt';

describe('preparing a linked question', () => {
  afterEach(cleanup);

  it('waits for clearance and consumes only the latest link, once, without a send timer', () => {
    const onPrepare = jest.fn();
    const initial = { scopeKey: 'account:dream', promptKey: 'symbols', enabled: false, onPrepare };
    const { rerender } = renderHook(useChatCategoryPrompt, { initialProps: initial });
    expect(onPrepare).not.toHaveBeenCalled();
    const prepareEmotions = jest.fn();
    const active = { ...initial, enabled: true, promptKey: 'emotions', onPrepare: prepareEmotions };
    rerender(active);
    expect(prepareEmotions).toHaveBeenCalledTimes(1);
    rerender({ ...active, enabled: false });
    rerender({ ...active, onPrepare });
    expect(onPrepare).not.toHaveBeenCalled();
  });

  it('can open the same suggestion for another dream, or after a new explicit navigation', () => {
    const onPrepare = jest.fn();
    const initial = { scopeKey: 'account:dream', promptKey: 'synthesis' as string | null, enabled: true, onPrepare };
    const { rerender } = renderHook(useChatCategoryPrompt, { initialProps: initial });
    const another = { ...initial, scopeKey: 'account:another' };
    rerender(another);
    expect(onPrepare).toHaveBeenCalledTimes(2);
    rerender({ ...another, promptKey: null });
    expect(onPrepare).toHaveBeenCalledTimes(2);
    rerender(another);
    expect(onPrepare).toHaveBeenCalledTimes(3);
  });
});
