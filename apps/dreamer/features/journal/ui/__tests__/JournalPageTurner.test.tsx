/* @jest-environment jsdom */
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { JournalAfterStory } from '@/apps/dreamer/features/journal/ui/JournalAfterStory';
import { JournalPageTurner, useJournalPageLaidOut, useJournalPageReadable, useJournalPageVisible } from '@/apps/dreamer/features/journal/ui/JournalPageTurner';
import { useJournalPageTurns } from '@/apps/dreamer/features/journal/ui/pageTurns';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { HeaderScrollContext } from '@/shared/ui/scrollDepth';

type Pan = Record<'onBegin' | 'onStart' | 'onUpdate' | 'onEnd' | 'onFinalize', (event?: { translationX: number; velocityX: number }) => void>;
let mockPan: Pan;
const mockReactions = new Set<() => void>();
const mockValue = <T,>(initial: T) => {
  let current = initial;
  return { get: () => current, set: (next: T) => { current = next; for (const react of [...mockReactions]) react(); } };
};
/** The fades from a likeness to its page, held half way: each has still to say whether it ran to its end. */
let mockFades: ((finished: boolean) => void)[] | null = null;

jest.mock('react-native-gesture-handler', () => ({
  Gesture: {
    Pan: () => {
      const handlers: Record<string, unknown> = {};
      const pan: Record<string, unknown> = {};
      for (const name of ['enabled', 'activeOffsetX', 'failOffsetY', 'hitSlop']) pan[name] = () => pan;
      for (const name of ['onBegin', 'onStart', 'onUpdate', 'onEnd', 'onFinalize']) pan[name] = (handler: unknown) => { handlers[name] = handler; return pan; };
      mockPan = handlers as Pan;
      return pan;
    },
  },
  GestureDetector: ({ children }: React.PropsWithChildren) => children,
}));
// Shared values that last, and reactions that follow them: a turn runs as on the UI runtime,
// with every animation over at once, unless the fades from a likeness to its page are held.
jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const stub = jest.requireActual('../../../../../../tests/react-native-reanimated-stub') as Record<string, unknown>;
  return {
    ...stub,
    __esModule: true,
    default: {
      View: ({ children, testID, onTouchStart }: { children?: React.ReactNode; testID?: string; onTouchStart?: () => void }) => (
        <div data-testid={testID} onTouchStart={onTouchStart}>{children}</div>),
    },
    useSharedValue: (initial: unknown) => React.useState(() => mockValue(initial))[0],
    withTiming: (value: unknown, config: { duration: number }, callback?: (finished: boolean) => void) => {
      if (mockFades && callback && config.duration === 240) {
        mockFades.push(callback);
        return 0.5;
      }
      callback?.(true);
      return value;
    },
    useAnimatedStyle: () => null,
    useAnimatedReaction: (prepare: () => unknown, react: (next: unknown, previous: unknown) => void) => {
      React.useEffect(() => {
        let previous: unknown = null;
        const run = () => {
          const next = prepare();
          if (next === previous) return;
          const before = previous;
          previous = next;
          react(next, before);
        };
        mockReactions.add(run);
        run();
        return () => { mockReactions.delete(run); };
      });
    },
  };
});
jest.mock('expo-haptics', () => ({ selectionAsync: async () => {} }));
jest.mock('react-native', () => {
  const actual = jest.requireActual('../../../../../../tests/react-native-stub') as Record<string, unknown>;
  return { ...actual, AccessibilityInfo: { isScreenReaderEnabled: async () => false } };
});
jest.mock('@/apps/dreamer/features/journal/ui/JournalPagePreview', () => ({
  JournalPagePreview: ({ dream }: { dream: { title: string } }) => <p data-testid="likeness">{dream.title}</p>,
}));
jest.mock('@/apps/dreamer/features/journal/ui/JournalTonightPage', () => ({
  JournalTonightPage: ({ interactive }: { interactive: boolean }) => <p data-testid="tonight">{interactive ? 'open' : 'drawn'}</p>,
}));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPageEdges', () => ({ JournalPageEdges: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'light', ambience: 'light' }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({ getNoctaliaDesignTokens: () => ({ surface: { overlay: '#000' } }) }));

/** The journal, latest dream first. */
const JOURNAL = ['fifth', 'fourth', 'third', 'second', 'first'].map((title, index) => (
  { id: 5 - index, title, transcript: title } as DreamAnalysis));
const likenesses = () => screen.queryAllByTestId('likeness').map((node) => node.textContent);
let onTurn: jest.Mock<void, [DreamAnalysis]>;
let whenVisible: (() => void) | undefined;

function Page() {
  const laidOut = useJournalPageLaidOut();
  const visible = useJournalPageVisible();
  const turns = useJournalPageTurns('dream');
  useEffect(laidOut, [laidOut]);
  useLayoutEffect(() => { if (visible) whenVisible?.(); }, [visible]);
  return <button onClick={() => turns?.turn(true)}>next</button>;
}

function Journal({ opensOn, dreams = JOURNAL, hint = false }: { opensOn: number; dreams?: DreamAnalysis[]; hint?: boolean }) {
  const [id, setId] = useState(opensOn);
  const at = dreams.findIndex((dream) => dream.id === id);
  return (
    <JournalPageTurner dream={dreams[at]} newer={dreams[at - 1] ?? null} older={dreams[at + 1] ?? null} tonight hint={hint} onExit={() => {}}
      onTurn={(dream) => { onTurn(dream); setId(dream.id); }}>
      <Page key={id} />
    </JournalPageTurner>
  );
}

const BACK = 300;
const ON = -300;
function swipe(translationX: number) {
  mockPan.onBegin();
  mockPan.onStart();
  mockPan.onUpdate({ translationX, velocityX: 0 });
  mockPan.onEnd({ translationX, velocityX: 0 });
  mockPan.onFinalize();
}
function tap() {
  mockPan.onBegin();
  mockPan.onFinalize();
}
/** Time goes by, React drawing as it does. */
const pass = (ms: number) => {
  for (let at = 0; at < ms; at += 16) act(() => { jest.advanceTimersByTime(16); });
};

beforeEach(() => {
  jest.useFakeTimers();
  onTurn = jest.fn();
  whenVisible = undefined;
  mockFades = null;
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

describe('JournalPageTurner', () => {
  it('lets the page turned to in first, then draws the pages either side of it', () => {
    render(<Journal opensOn={4} />);
    expect(likenesses()).toEqual(['fifth', 'third']);

    let whenShown: (string | null)[] = [];
    whenVisible = () => { whenShown = likenesses(); };
    act(() => swipe(BACK));
    pass(200);

    expect(onTurn.mock.calls.map(([dream]) => dream.title)).toEqual(['third']);
    expect(whenShown).toEqual(['fifth', 'third']);
    expect(likenesses()).toEqual(['fourth', 'second']);
  });

  it('turns again only once the next page is drawn, and never onto another one', () => {
    render(<Journal opensOn={5} />);
    onTurn.mockImplementation((dream) => { expect(likenesses()).toContain(dream.title); });

    // The next swipe comes as the page turned to shows, before its neighbours are drawn.
    whenVisible = () => {
      const turned = onTurn.mock.calls.length;
      if (turned < 3) swipe(BACK);
      expect(onTurn).toHaveBeenCalledTimes(turned);
    };
    act(() => swipe(BACK));
    pass(1000);

    expect(onTurn.mock.calls.map(([dream]) => dream.title)).toEqual(['fourth', 'third', 'second']);
    expect(likenesses()).toEqual(['third', 'first']);
  });

  // iOS reports no travel before the hand lifts, Android one of nothing.
  it.each([
    { way: 'back', velocityX: 900, to: 'second', reported: false },
    { way: 'back', velocityX: 900, to: 'second', reported: true },
    { way: 'on', velocityX: -900, to: 'fourth', reported: false },
    { way: 'on', velocityX: -900, to: 'fourth', reported: true },
  ])('turns $way on a flick too short for the page to follow, and can be turned again (reported: $reported)', ({ velocityX, to, reported }: { velocityX: number; to: string; reported: boolean }) => {
    render(<Journal opensOn={3} />);
    act(() => {
      mockPan.onBegin();
      mockPan.onStart();
      if (reported) mockPan.onUpdate({ translationX: 0, velocityX });
      mockPan.onEnd({ translationX: 0, velocityX });
      mockPan.onFinalize();
    });
    expect(onTurn.mock.calls.map(([dream]) => dream.title)).toEqual([to]);
    pass(200);
    act(() => swipe(velocityX > 0 ? ON : BACK));
    expect(onTurn).toHaveBeenLastCalledWith(JOURNAL[2]);
  });

  it('turns no page for a hand that went nowhere, then turns as usual', () => {
    render(<Journal opensOn={3} />);
    act(() => {
      mockPan.onBegin();
      mockPan.onStart();
      mockPan.onEnd({ translationX: 1, velocityX: 40 });
      mockPan.onFinalize();
    });
    pass(1000);
    expect(onTurn).not.toHaveBeenCalled();
    act(() => swipe(BACK));
    expect(onTurn).toHaveBeenCalledWith(JOURNAL[3]);
  });

  it('follows its neighbours when a dream is deleted or arrives', () => {
    const view = render(<Journal opensOn={4} />);
    view.rerender(<Journal opensOn={4} dreams={JOURNAL.filter((dream) => dream.id !== 3)} />);
    expect(likenesses()).toEqual(['fifth', 'second']);
    act(() => swipe(BACK));
    expect(onTurn.mock.lastCall?.[0].title).toBe('second');
    pass(200);

    view.rerender(<Journal opensOn={4} dreams={JOURNAL} />);
    expect(likenesses()).toEqual(['third', 'first']);
    act(() => swipe(ON));
    expect(onTurn.mock.lastCall?.[0].title).toBe('third');
  });

  it('still turns after a turn that led nowhere', () => {
    function Stuck() {
      return (
        <JournalPageTurner dream={JOURNAL[1]} newer={JOURNAL[0]} older={JOURNAL[2]} hint={false} onExit={() => {}} onTurn={onTurn}>
          <Page />
        </JournalPageTurner>
      );
    }
    render(<Stuck />);
    act(() => swipe(BACK));
    pass(1000);
    act(() => swipe(BACK));
    expect(onTurn).toHaveBeenCalledTimes(2);
  });

  it('draws the pages either side after what the reader does', () => {
    let press = () => {};
    let whenPressed: (string | null)[] | undefined;
    function Pressable() {
      const [pressed, setPressed] = useState(false);
      useEffect(() => { press = () => setPressed(true); }, []);
      useLayoutEffect(() => { if (pressed) whenPressed = likenesses(); }, [pressed]);
      return null;
    }
    render(<><Journal opensOn={4} hint /><Pressable /></>);
    act(() => { mockPan.onBegin(); press(); });
    expect(whenPressed).toEqual([]);
    expect(likenesses()).toEqual(['fifth', 'third']);
  });

  describe('opening on its likeness', () => {
    const likeness = () => screen.queryByTestId('journal.page.opening');
    /** A dream's page, its painting coming a while after its words. */
    function Opened({ paintedAfter }: { paintedAfter: number }) {
      const [painted, setPainted] = useState(false);
      useEffect(() => {
        const timer = setTimeout(() => setPainted(true), paintedAfter);
        return () => clearTimeout(timer);
      }, [paintedAfter]);
      return <><p>story</p><JournalAfterStory atOnce={false} height={850} pageReady={painted}><p>reading</p></JournalAfterStory></>;
    }
    const open = (paintedAfter: number) => render(
      <JournalPageTurner dream={JOURNAL[1]} newer={JOURNAL[0]} older={JOURNAL[2]} opensOnLikeness onExit={() => {}} onTurn={onTurn}>
        <Opened paintedAfter={paintedAfter} />
      </JournalPageTurner>);

    it('lays the page out whole beneath it before the page takes over', () => {
      open(200);
      expect(likeness()).not.toBeNull();
      expect(screen.queryByText('story')).toBeNull();
      pass(100);
      expect(screen.getByText('story')).toBeTruthy();
      expect(screen.getByText('reading')).toBeTruthy();
      expect(likeness()).not.toBeNull();
      pass(200);
      expect(likeness()).toBeNull();
    });

    it('takes over after a while without its painting, or as soon as it is touched', () => {
      open(5000);
      pass(800);
      expect(likeness()).not.toBeNull();
      pass(200);
      expect(likeness()).toBeNull();

      cleanup();
      open(5000);
      pass(100);
      fireEvent.touchStart(screen.getByText('reading'));
      expect(likeness()).toBeNull();
    });
  });

  describe('scrolled while its likeness still shows', () => {
    const scroll = mockValue(0);
    type Scroll = React.ContextType<typeof HeaderScrollContext>;
    const scrolled = (children: React.ReactNode) => (
      <HeaderScrollContext.Provider value={scroll as unknown as Scroll}>{children}</HeaderScrollContext.Provider>);
    let inFront: number;
    beforeEach(() => {
      scroll.set(0);
      mockFades = [];
      inFront = 0;
      whenVisible = () => { inFront += 1; };
    });

    it('shows the page it opens on at once, never its words at two heights', () => {
      render(scrolled(
        <JournalPageTurner dream={JOURNAL[1]} newer={JOURNAL[0]} older={JOURNAL[2]} opensOnLikeness onExit={() => {}} onTurn={onTurn}>
          <Page />
        </JournalPageTurner>));
      pass(200);
      expect(mockFades).toHaveLength(1);
      expect(screen.queryByTestId('journal.page.opening')).not.toBeNull();
      act(() => scroll.set(0.4));
      expect(screen.queryByTestId('journal.page.opening')).not.toBeNull();
      // Pulled down at its top, the page moves too.
      act(() => scroll.set(-6));
      expect(screen.queryByTestId('journal.page.opening')).toBeNull();
      expect(inFront).toBe(1);
    });

    it.each([
      { towards: 'an earlier', way: BACK, opensOn: 4, sides: ['fourth', 'second'] },
      { towards: 'a later', way: ON, opensOn: 3, sides: ['fifth', 'third'] },
    ])('shows the page of $towards dream turned to at once', ({ way, opensOn, sides }: { way: number; opensOn: number; sides: string[] }) => {
      render(scrolled(<Journal opensOn={opensOn} />));
      inFront = 0;
      act(() => swipe(way));
      pass(200);
      expect(mockFades).toHaveLength(1);
      expect(inFront).toBe(0);
      act(() => scroll.set(6));
      expect(inFront).toBe(1);
      // The fade it cut short says so, and changes nothing more.
      act(() => mockFades?.[0](false));
      pass(200);
      expect(likenesses()).toEqual(sides);
      // The page can be turned again.
      scroll.set(0);
      act(() => swipe(way));
      expect(onTurn).toHaveBeenCalledTimes(2);
    });

    // Scrolled in the middle of a fade, the page could show at two heights while React lays it out.
    it('shows the page it opens on as soon as it is touched, before any scroll', () => {
      render(scrolled(
        <JournalPageTurner dream={JOURNAL[1]} newer={JOURNAL[0]} older={JOURNAL[2]} opensOnLikeness onExit={() => {}} onTurn={onTurn}>
          <Page />
        </JournalPageTurner>));
      // Before the page is laid out, there is nothing else to show.
      act(tap);
      expect(screen.queryByTestId('journal.page.opening')).not.toBeNull();
      pass(200);
      expect(mockFades).toHaveLength(1);
      act(() => mockPan.onBegin());
      expect(screen.queryByTestId('journal.page.opening')).toBeNull();
      expect(inFront).toBe(1);
    });

    it.each([
      { towards: 'an earlier', way: BACK, opensOn: 4 },
      { towards: 'a later', way: ON, opensOn: 3 },
    ])('shows the page of $towards dream turned to as soon as it is touched', ({ way, opensOn }: { way: number; opensOn: number }) => {
      render(scrolled(<Journal opensOn={opensOn} />));
      inFront = 0;
      act(() => swipe(way));
      // The page has laid itself out, and is let in two frames on: until then its likeness stays.
      act(() => { jest.advanceTimersByTime(16); });
      act(tap);
      expect(inFront).toBe(0);
      pass(200);
      expect(mockFades).toHaveLength(1);
      expect(inFront).toBe(0);
      act(tap);
      expect(inFront).toBe(1);
      act(() => mockFades?.[0](false));
      pass(200);
      act(() => swipe(way));
      expect(onTurn).toHaveBeenCalledTimes(2);
    });

    it('never fades a page in under a finger already on it', () => {
      const { unmount } = render(scrolled(
        <JournalPageTurner dream={JOURNAL[1]} newer={JOURNAL[0]} older={JOURNAL[2]} opensOnLikeness onExit={() => {}} onTurn={onTurn}>
          <Page />
        </JournalPageTurner>));
      act(() => mockPan.onBegin());
      expect(screen.queryByTestId('journal.page.opening')).not.toBeNull();
      pass(200);
      expect(mockFades).toEqual([]);
      expect(screen.queryByTestId('journal.page.opening')).toBeNull();
      expect(inFront).toBe(1);
      unmount();

      render(scrolled(<Journal opensOn={4} />));
      inFront = 0;
      act(() => swipe(BACK));
      act(() => mockPan.onBegin());
      expect(inFront).toBe(0);
      pass(200);
      expect(mockFades).toEqual([]);
      expect(inFront).toBe(1);
    });

    it('turns from the page just come in, whose turn React has not ended yet', () => {
      render(scrolled(<Journal opensOn={1} />));
      act(() => swipe(ON));
      pass(200);
      expect(mockFades).toHaveLength(1);
      // No page lay before the one turned over: one lies before this one.
      act(() => swipe(BACK));
      act(() => mockFades?.[0](false));
      pass(200);
      expect(onTurn.mock.calls.map(([dream]) => dream.title)).toEqual(['second', 'first']);
    });

    it('ends the turn once when the page is scrolled just before the fade starts', () => {
      render(scrolled(<Journal opensOn={4} />));
      inFront = 0;
      act(() => swipe(BACK));
      // The page has laid itself out, and is let in two frames on.
      act(() => { jest.advanceTimersByTime(16); });
      expect(mockFades).toEqual([]);
      act(() => scroll.set(6));
      expect(inFront).toBe(1);
      pass(200);
      expect(mockFades).toEqual([]);
      scroll.set(0);
      act(() => swipe(BACK));
      expect(onTurn).toHaveBeenCalledTimes(2);
    });

    it('waits for the page turned to when the page scrolled was the one turned over', () => {
      let layOut = () => {};
      function Slow() {
        const laidOut = useJournalPageLaidOut();
        const visible = useJournalPageVisible();
        useLayoutEffect(() => { if (visible) whenVisible?.(); }, [visible]);
        useEffect(() => { layOut = laidOut; }, [laidOut]);
        return null;
      }
      render(scrolled(
        <JournalPageTurner dream={JOURNAL[1]} newer={JOURNAL[0]} older={JOURNAL[2]} hint={false} onExit={() => {}} onTurn={onTurn}>
          <Slow />
        </JournalPageTurner>));
      inFront = 0;
      act(() => swipe(BACK));
      act(() => scroll.set(30));
      pass(200);
      expect(inFront).toBe(0);
      // Scrolled itself before it was laid out, the page turned to comes in without a fade.
      act(() => { layOut(); });
      pass(100);
      expect(mockFades).toEqual([]);
      expect(inFront).toBe(1);
    });

    it.each([
      ['scrolled once its words are in place', ['words', 'scroll']],
      ['scrolled just before they are', ['scroll', 'words']],
      ['touched once its words are in place', ['words', 'touch']],
    ])('shows the page turned to without waiting for its painting when %s', (_when: string, steps: string[]) => {
      let wordsInPlace = () => {};
      let layOut = () => {};
      function Unpainted() {
        const readable = useJournalPageReadable();
        const laidOut = useJournalPageLaidOut();
        const visible = useJournalPageVisible();
        useLayoutEffect(() => { if (visible) whenVisible?.(); }, [visible]);
        useEffect(() => { wordsInPlace = readable; layOut = laidOut; }, [laidOut, readable]);
        return null;
      }
      render(scrolled(
        <JournalPageTurner dream={JOURNAL[1]} newer={JOURNAL[0]} older={JOURNAL[2]} hint={false} onExit={() => {}} onTurn={onTurn}>
          <Unpainted />
        </JournalPageTurner>));
      inFront = 0;
      act(() => swipe(BACK));
      for (const step of steps) {
        expect(inFront).toBe(0);
        act(() => {
          if (step === 'words') wordsInPlace();
          else if (step === 'scroll') scroll.set(30);
          else tap();
        });
      }
      pass(32);
      expect(inFront).toBe(1);
      // Its painting come at last, or the longest wait over, the turn does not end a second time.
      act(() => { layOut(); });
      pass(1000);
      expect(mockFades).toEqual([]);
      expect(inFront).toBe(1);
    });
  });

  it('opens the latest dream without tonight’s page, drawn once the page has fallen shut', () => {
    render(<Journal opensOn={5} hint />);
    expect(screen.queryByTestId('tonight')).toBeNull();
    pass(3000);
    expect(screen.getByTestId('tonight').textContent).toBe('drawn');
    act(() => swipe(ON));
    expect(screen.getByTestId('tonight').textContent).toBe('open');
  });

  it('reaches tonight’s page from a swipe made before it was drawn', () => {
    render(<Journal opensOn={5} hint />);
    act(() => swipe(ON));
    expect(screen.getByTestId('tonight').textContent).toBe('open');
    act(() => swipe(BACK));
    expect(screen.getByTestId('tonight').textContent).toBe('drawn');
    expect(onTurn).not.toHaveBeenCalled();
  });

  it('reaches tonight’s page at once from the control at the page’s foot', () => {
    render(<Journal opensOn={5} hint />);
    fireEvent.click(screen.getByText('next'));
    expect(screen.getByTestId('tonight').textContent).toBe('open');
  });
});
