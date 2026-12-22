/* @jest-environment jsdom */
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { JournalAfterStory } from '@/apps/dreamer/features/journal/ui/JournalAfterStory';

const PAGE = 850;
/** Where the text starts on its page, and where the story ends in it. */
const TEXT = 600;
let mockStory = 400;
let mockInFront = false;
let mockOpening = false;
let mockLaidOut: (() => void) | undefined;
const mockPageLaidOut = jest.fn();

jest.mock('react-native', () => ({
  View: ({ children, ref, style, onLayout }: { children?: React.ReactNode; ref?: React.Ref<HTMLDivElement>; style?: { height?: number }; onLayout?: () => void }) => {
    mockLaidOut = onLayout;
    return <div ref={ref} data-testid="paper" data-height={style?.height}>{children}</div>;
  },
}));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPageTurner', () => ({
  useJournalPageVisible: () => mockInFront,
  useJournalPageOpening: () => mockOpening,
  useJournalPageLaidOut: () => mockPageLaidOut,
}));

const mounted = jest.fn();
function Reading() {
  useEffect(() => { mounted(); }, []);
  return <p>reading</p>;
}
/** Something else on the screen, and what it finds drawn once pressed. */
let press: () => void;
let foundReading: boolean | undefined;
function Pressable() {
  const [pressed, setPressed] = useState(false);
  useEffect(() => { press = () => setPressed(true); }, []);
  useLayoutEffect(() => { if (pressed) foundReading = screen.queryByText('reading') !== null; }, [pressed]);
  return null;
}
const ref = React.createRef<{ draw: () => void }>();
const page = ({ atOnce = false, pageReady = true } = {}) => (
  <>
    <Pressable />
    <JournalAfterStory ref={ref} atOnce={atOnce} height={PAGE} pageReady={pageReady}><Reading /></JournalAfterStory>
  </>
);

describe('JournalAfterStory', () => {
  beforeEach(() => {
    mockStory = 400;
    mockInFront = false;
    mockOpening = false;
    foundReading = undefined;
    mounted.mockClear();
    mockPageLaidOut.mockReset();
    jest.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'paper' ? mockStory : TEXT;
    });
    jest.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) { return this.parentElement; });
  });
  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  it('waits for the page to be in front when the story fills it, on a page of paper', () => {
    const view = render(page());
    expect(screen.queryByText('reading')).toBeNull();
    expect(screen.getByTestId('paper').dataset.height).toBe(String(PAGE));
    // A page turned to is let in with its story alone.
    expect(mockPageLaidOut).toHaveBeenCalled();

    mockInFront = true;
    view.rerender(page());
    expect(screen.getByText('reading')).toBeTruthy();
    expect(screen.queryByTestId('paper')).toBeNull();
  });

  it('lets what the reader does through first', () => {
    mockInFront = true;
    mockPageLaidOut.mockImplementation(() => press());
    render(page());
    expect(foundReading).toBe(false);
    expect(screen.getByText('reading')).toBeTruthy();
  });

  it('comes beneath the likeness the page opens on, which the page leaves only then', () => {
    mockOpening = true;
    const whenLaidOut: boolean[] = [];
    mockPageLaidOut.mockImplementation(() => { whenLaidOut.push(screen.queryByText('reading') !== null); });
    const view = render(page({ pageReady: false }));
    expect(screen.getByText('reading')).toBeTruthy();
    expect(whenLaidOut).toEqual([]);
    view.rerender(page());
    expect(whenLaidOut).toEqual([true]);

    cleanup();
    render(page());
    expect(whenLaidOut).toEqual([true, true]);
  });

  it('comes at once to a page scrolled before it is in front', () => {
    render(page());
    act(() => ref.current?.draw());
    expect(screen.getByText('reading')).toBeTruthy();
  });

  it('comes with a story that leaves room for it, before the page is seen', () => {
    mockStory = 200;
    render(page());
    expect(screen.getByText('reading')).toBeTruthy();
  });

  it('comes when the story is set anew and then leaves room for it', () => {
    render(page());
    mockStory = 200;
    act(() => mockLaidOut?.());
    expect(screen.getByText('reading')).toBeTruthy();
  });

  it('comes at once when the page has more to do than be read, and stays', () => {
    const view = render(page());
    view.rerender(page({ atOnce: true }));
    expect(screen.getByText('reading')).toBeTruthy();
    view.rerender(page());
    mockInFront = true;
    view.rerender(page());
    mockInFront = false;
    view.rerender(page());
    expect(screen.getByText('reading')).toBeTruthy();
    expect(mounted).toHaveBeenCalledTimes(1);
  });
});
