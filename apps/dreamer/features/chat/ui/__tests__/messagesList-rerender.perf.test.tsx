// @vitest-environment happy-dom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
let streamingForTest = false;

vi.mock('react-native', async () => {
  const React = await import('react');
  return {
    Platform: {
      OS: 'web',
      select: (obj: Record<string, any>) => obj.web ?? obj.default,
    },
    NativeModules: {},
    InteractionManager: {
      runAfterInteractions: (cb: () => void) => {
        cb();
        return { cancel: () => {} };
      },
    },
    View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    SafeAreaView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    ScrollView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    Image: (props: { alt?: string }) => <img alt={props.alt ?? ''} />,
    Pressable: ({ children, onPress }: { children?: React.ReactNode; onPress?: () => void }) => (
      <button onClick={onPress}>{children}</button>
    ),
    StyleSheet: { create: (styles: any) => styles, absoluteFillObject: {} },
  };
});

vi.mock('@/components/ui/icon-symbol', () => ({
  IconSymbol: () => null,
}));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('react-native-reanimated', async () => {
  const React = await import('react');
  const Animated = {
    View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    ScrollView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    createAnimatedComponent: (Component: any) => Component,
  };

  return {
    __esModule: true,
    default: Animated,
    ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
    Easing: { out: (fn: any) => fn, quad: () => 0 },
    runOnJS: (fn: any) => fn,
    useAnimatedReaction: (prepare: () => unknown, react: (current: unknown, previous: unknown) => void) => {
      const value = prepare();
      React.useEffect(() => { react(value, null); }, [react, value]);
    },
    useAnimatedStyle: (factory: () => any) => factory(),
    useSharedValue: (value: any) => ({ value }),
    withDelay: (_delay: number, value: any) => value,
    withRepeat: (value: any) => value,
    withSequence: (...values: any[]) => values[values.length - 1],
    withTiming: (value: any) => value,
  };
});

vi.mock('@legendapp/list/reanimated', async () => {
  const React = await import('react');

  return {
    AnimatedLegendList: ({
      data,
      renderItem,
      keyExtractor,
      recycleItems,
      ListHeaderComponent,
      ListFooterComponent,
    }: any) => (
      <div data-recycle-items={String(recycleItems)}>
        {ListHeaderComponent}
        {data.map((item: any, index: number) => (
          <React.Fragment key={recycleItems ? index : keyExtractor?.(item) ?? index}>
            {renderItem({ item, index })}
          </React.Fragment>
        ))}
        {ListFooterComponent}
      </div>
    ),
  };
});

vi.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => {
    return {
      mode: 'dark',
      colors: {
        accent: '#00f',
      accentText: '#00f',
        backgroundCard: '#111',
        backgroundDark: '#000',
        backgroundSecondary: '#222',
        divider: '#333',
        textPrimary: '#fff',
        textSecondary: '#aaa',
      },
      shadows: {},
    };
  },
}));

vi.mock('@/apps/dreamer/features/chat/ChatContext', () => ({
  MessageContextProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  useComposerHeightContext: () => ({ composerHeight: { value: { value: 0 }, get: () => 0, set: () => {} } }),
  useKeyboardStateContext: () => ({ isKeyboardVisible: { value: { value: false }, get: () => false, set: () => {} } }),
  useMessageListContext: () => ({ isNearBottom: { value: { value: true }, get: () => true, set: () => {} } }),
  useNewMessageAnimationContext: () => ({
    isStreaming: { value: { value: false }, get: () => streamingForTest, set: () => {} },
    hasAnimatedMessages: { current: new Set<string>() },
  }),
}));

vi.mock('@/apps/dreamer/features/chat/useChatList', () => ({
  useAutoScrollOnNewMessage: () => {},
  useKeyboardAwareMessageList: () => {},
  useKeyboardSpacer: () => ({ height: 0, onLayout: () => {} }),
  useFollowComposerResize: () => () => {},
  useMessageListProps: () => ({
    ref: { current: null },
    onContentSizeChange: () => {},
    onLayout: () => {},
    onScroll: () => {},
  }),
  useRevealLatestMessageOnOpen: () => {},
  useScrollWhenComposerSizeUpdates: () => {},
  useUpdateLastMessageIndex: () => {},
}));

vi.mock('../FadeInStaggered', () => ({
  FadeInStaggered: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  TextFadeInStaggeredIfStreaming: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../ScrollToBottomButton', () => ({
  ScrollToBottomButton: () => null,
}));

vi.mock('@/apps/dreamer/core/ui/MarkdownText', () => ({
  MarkdownText: ({ children }: { children: string }) => <>{children}</>,
}));


describe('MessagesList streaming visibility', () => {
  it('shows every received fragment immediately and keeps earlier text when the stream grows', async () => {
    streamingForTest = true;
    const { MessagesList } = await import('../MessagesList');
    const user = { id: 'user-stream', role: 'user', text: 'A synthetic question' };
    const utils = render(<MessagesList messages={[user] as any} />);
    try {
      const reply = { id: 'streaming-reply', role: 'model', text: 'The first fragment' };
      utils.rerender(<MessagesList messages={[user, reply] as any} />);
      expect(utils.container.textContent).toContain('The first fragment');
      utils.rerender(<MessagesList messages={[user, { ...reply, text: 'The first fragment followed by more text' }] as any} />);
      expect(utils.container.textContent).toContain('The first fragment followed by more text');
    } finally {
      streamingForTest = false;
      utils.unmount();
    }
  });
});


describe('MessagesList terminal errors', () => {
  it('offers retry only when the error carries an actionable retry request', async () => {
    const { MessagesList } = await import('../MessagesList');
    const failed = { id: 'quota-error', role: 'model', text: 'Current plan limit reached', meta: { isError: true } };
    const onRetryMessage = vi.fn();
    const utils = render(<MessagesList messages={[failed] as any} onRetryMessage={onRetryMessage} />);
    try {
      expect(utils.container.querySelectorAll('button').length).toBe(0);
      utils.rerender(<MessagesList messages={[{ ...failed, meta: { isError: true, retry: { messageText: 'Try again' } } }] as any} onRetryMessage={onRetryMessage} />);
      expect(utils.container.querySelectorAll('button').length).toBe(1);
    } finally { utils.unmount(); }
  });
});


describe('MessagesList recycled rows', () => {
  it('updates reused rows without retaining the previous message or retry action', async () => {
    const { MessagesList } = await import('../MessagesList');
    const onRetryMessage = vi.fn();
    const previous = {
      id: 'previous-error',
      role: 'model',
      text: 'Previous failed reply',
      meta: { isError: true, retry: { messageText: 'Retry previous reply' } },
    };
    const next = {
      id: 'next-error',
      role: 'model',
      text: 'Next failed reply',
      meta: { isError: true, retry: { messageText: 'Retry next reply' } },
    };
    const recovered = { id: 'recovered-reply', role: 'model', text: 'Recovered reply' };

    const utils = render(<MessagesList messages={[previous] as any} onRetryMessage={onRetryMessage} />);
    try {
      expect(utils.container.querySelector('[data-recycle-items]')?.getAttribute('data-recycle-items')).toBe('true');
      expect(utils.container.textContent).toContain(previous.text);
      expect(utils.container.querySelectorAll('button')).toHaveLength(1);

      utils.rerender(<MessagesList messages={[next] as any} onRetryMessage={onRetryMessage} />);
      expect(utils.container.textContent).toContain(next.text);
      expect(utils.container.textContent).not.toContain(previous.text);
      utils.container.querySelector('button')?.click();
      expect(onRetryMessage).toHaveBeenCalledWith(next);

      utils.rerender(<MessagesList messages={[recovered] as any} onRetryMessage={onRetryMessage} />);
      expect(utils.container.textContent).toContain(recovered.text);
      expect(utils.container.querySelectorAll('button')).toHaveLength(0);
    } finally {
      utils.unmount();
    }
  });
});
