/** @jest-environment jsdom */
// Isolation exception: a device journey shows that « Try again » did nothing, not which
// render's handler the drawn row kept. The list stand-in renders a row again only when its
// item or `extraData` changes, like LegendList's containers, and with `recycleItems` reuses
// the row at the same position for another message.
import React, { useMemo } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, jest } from '@jest/globals';
import type { ChatMessage } from '@/apps/dreamer/core/types';

const mockListProps: { current: any } = { current: null };
const mockDrawText = jest.fn();

jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: (options: any) => options.android ?? options.default },
  Pressable: ({ children, onPress, accessibilityLabel }: any) => (
    <button aria-label={accessibilityLabel} onClick={onPress}>{children}</button>
  ),
  StyleSheet: { create: (styles: any) => styles },
  Text: ({ children }: any) => <span>{children}</span>,
  View: ({ children }: any) => <div>{children}</div>,
}));
jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: require('@/shared/design/journalTheme').DarkTheme, mode: 'dark' }),
}));
jest.mock('@/apps/dreamer/features/chat/ChatContext', () => ({
  MessageContextProvider: ({ children }: any) => <>{children}</>,
  useComposerHeightContext: () => ({ composerHeight: { get: () => 0 } }),
  useKeyboardStateContext: () => ({ isKeyboardVisible: { get: () => false } }),
  useMessageListContext: () => ({ isNearBottom: { get: () => true } }),
  useNewMessageAnimationContext: () => ({ isStreaming: { get: () => false }, hasAnimatedMessages: { current: new Set() } }),
}));
jest.mock('@/apps/dreamer/features/chat/useChatList', () => ({
  useKeyboardAwareMessageList: () => {},
  useKeyboardSpacer: () => ({ height: 0, onLayout: () => {} }),
  useFollowComposerResize: () => () => {},
  useRevealLatestMessageOnOpen: () => {},
  useUpdateLastMessageIndex: () => {},
  useMessageListProps: () => ({ ref: { current: null }, onContentSizeChange: () => {}, onLayout: () => {}, onScroll: () => {} }),
}));
jest.mock('@legendapp/list/reanimated', () => {
  const { memo } = require('react');
  const Row = memo(
    function Row({ item, index, renderItem }: any) { return renderItem({ item, index }); },
    (previous: any, next: any) => previous.item === next.item && previous.extraData === next.extraData,
  );
  return {
    AnimatedLegendList: ({ data, renderItem, keyExtractor, extraData, recycleItems, ...props }: any) => {
      mockListProps.current = props;
      return <div>{data.map((item: ChatMessage, index: number) => (
        <Row
          key={recycleItems ? index : keyExtractor(item)}
          item={item}
          index={index}
          renderItem={renderItem}
          extraData={extraData}
        />
      ))}</div>;
    },
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/apps/dreamer/core/ui/moti', () => ({ MotiView: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('../FadeInStaggered', () => ({ FadeInStaggered: ({ children }: any) => <>{children}</> }));
jest.mock('../ScrollToBottomButton', () => ({ ScrollToBottomButton: () => null }));
jest.mock('@/apps/dreamer/core/ui/MarkdownText', () => ({
  MarkdownText: ({ children }: any) => { mockDrawText(); return <span>{children}</span>; },
}));

const { MessagesList } = require('../MessagesList');

const question: ChatMessage = { id: 'request-1', role: 'user', text: 'Synthetic question', createdAt: 1 };
const failure: ChatMessage = {
  id: 'error-1', role: 'model', text: 'Synthetic failure', createdAt: 2,
  meta: { isError: true, retry: { messageText: 'Synthetic question', clientRequestId: 'request-1' } },
};

function Screen({ locked, onRetry }: { locked: boolean; onRetry: (message: ChatMessage, locked: boolean) => void }) {
  // The screen's handler closes over the send lock of its render, as the chat screen's does.
  const handleRetry = useMemo(() => (message: ChatMessage) => onRetry(message, locked), [locked, onRetry]);
  const messages = useMemo(() => [question, failure], []);
  return <MessagesList messages={messages} onRetryMessage={handleRetry} retryA11yLabel="Retry" />;
}

describe('MessagesList retry row', () => {
  it('runs the handler of the latest render, not the one the row was first drawn with', () => {
    const onRetry = jest.fn();
    // The error appears while the send lock is still held, then the lock is released.
    const view = render(<Screen locked onRetry={onRetry} />);
    view.rerender(<Screen locked={false} onRetry={onRetry} />);

    fireEvent.click(screen.getByLabelText('Retry'));

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledWith(failure, false);
  });

  it('draws no message again when a scroll starts or stops', () => {
    const onScrollStateChange = jest.fn();
    render(<MessagesList messages={[question, failure]} onRetryMessage={jest.fn()} retryA11yLabel="Retry"
      onScrollStateChange={onScrollStateChange} />);
    mockDrawText.mockClear();
    const { onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd } = mockListProps.current;
    for (const step of [onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd]) act(() => step());

    expect(onScrollStateChange.mock.calls).toEqual([[true], [false], [true], [false]]);
    expect(mockDrawText).not.toHaveBeenCalled();
  });

  it('shows the retry label next to its icon', () => {
    render(<Screen locked={false} onRetry={jest.fn()} />);
    expect(screen.getByLabelText('Retry').textContent).toBe('Retry');
  });

  it('offers no retry on a failed reply that carries no retry request', () => {
    const limitReached: ChatMessage = {
      id: 'error-limit', role: 'model', text: 'Synthetic plan limit reached', createdAt: 2, meta: { isError: true },
    };
    const view = render(<MessagesList messages={[question, limitReached]} onRetryMessage={jest.fn()} retryA11yLabel="Retry" />);

    expect(view.container.textContent).toContain(limitReached.text);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows in a reused row only the message it now holds, with that message’s retry', () => {
    const failedReply = (id: string, text: string): ChatMessage => ({
      id, role: 'model', text, createdAt: 2,
      meta: { isError: true, retry: { messageText: `${text} question`, clientRequestId: `${id}-request` } },
    });
    const previous = failedReply('error-previous', 'Previous failed reply');
    const next = failedReply('error-next', 'Next failed reply');
    const recovered: ChatMessage = { id: 'reply-recovered', role: 'model', text: 'Recovered reply', createdAt: 3 };
    const onRetry = jest.fn();
    const view = render(<MessagesList messages={[previous]} onRetryMessage={onRetry} retryA11yLabel="Retry" />);

    view.rerender(<MessagesList messages={[next]} onRetryMessage={onRetry} retryA11yLabel="Retry" />);
    expect(view.container.textContent).toContain(next.text);
    expect(view.container.textContent).not.toContain(previous.text);
    fireEvent.click(screen.getByLabelText('Retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledWith(next);

    view.rerender(<MessagesList messages={[recovered]} onRetryMessage={onRetry} retryA11yLabel="Retry" />);
    expect(view.container.textContent).toContain(recovered.text);
    expect(screen.queryByLabelText('Retry')).toBeNull();
  });
});
