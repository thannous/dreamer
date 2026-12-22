/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';

type Journal = Record<string, unknown> & { dreams: Partial<DreamAnalysis>[]; loaded: boolean };

const mockStatus = { status: 'ready', target: 'device' };
let mockJournal: Journal;
jest.mock('../useDreamJournal', () => ({ useDreamJournal: () => mockJournal }));
// The focus reaches a screen through a context, as in expo-router.
const mockFocus = React.createContext(true);
jest.mock('expo-router', () => ({ useIsFocused: () => require('react').useContext(mockFocus) }));
jest.mock('@/shared/auth/AuthContext', () => ({ AuthContext: require('react').createContext({ user: { id: 'u' } }) }));
jest.mock('@/apps/dreamer/core/hooks/useNetworkOnline', () => ({ useNetworkOnline: () => true }));
jest.mock('../media/dreamMediaService', () => ({ getDirectDreamMediaUrl: () => undefined }));
// The picture is on the phone: only the read of its address takes time.
jest.mock('../media/diskCache', () => ({
  resolveWithDiskCache: async ({ imageUrl }: { imageUrl: string }) => {
    await new Promise(resolve => setTimeout(resolve, 30));
    return { imageUrl: `file:///${imageUrl}`, imageStatus: 'ready', thumbnailStatus: 'missing' };
  },
}));

const { flushSync } = require('react-dom') as { flushSync: (update: () => void) => void };
const { DreamsProvider, useDreams, useDreamsActions } = require('../DreamsContext') as typeof import('../DreamsContext');
const { withBackgroundJournal } = require('../withBackgroundJournal') as typeof import('../withBackgroundJournal');
const { useDreamMedia } = require('../media/useDreamMedia') as typeof import('../media/useDreamMedia');
const { useCountUp } = require('@/apps/dreamer/features/trends/useCountUp') as typeof import('@/apps/dreamer/features/trends/useCountUp');

const journal = (ids: number[], extra: Record<string, unknown> = {}): Journal => ({
  dreams: ids.map(id => ({ id, imageUrl: `${id}.webp` })), loaded: true, persistenceState: mockStatus, addDream: jest.fn(), ...extra,
});

describe('a screen that computes on the whole journal', () => {
  /** What the screen shows at each of its renders. */
  let shown: string[] = [];
  let addDream: unknown;
  const Reader = () => {
    const { dreams, loaded, persistenceState } = useDreams();
    const picture = useDreamMedia(dreams[0] as DreamAnalysis).imageUrl;
    const count = useCountUp(dreams.length, { fromZero: false, still: false });
    shown.push(`${loaded ? dreams.map(dream => dream.id).join('+') : 'loading'} ${persistenceState.status} ${count} ${picture}`);
    return null;
  };
  const Actions = () => {
    addDream = useDreamsActions().addDream;
    return null;
  };
  const Screen = withBackgroundJournal(() => <><Reader /><Actions /></>);
  const screen = <Screen />;
  let update: (next: { journal?: Journal; focused?: boolean }) => void;

  const App = () => {
    const [focused, setFocused] = React.useState(true);
    const [, redraw] = React.useReducer((n: number) => n + 1, 0);
    // Only what the write itself has to wait for: later renders come after, on their own.
    update = next => flushSync(() => {
      if (next.journal) mockJournal = next.journal;
      if (next.focused !== undefined) setFocused(next.focused);
      redraw();
    });
    return <DreamsProvider><mockFocus.Provider value={focused}>{screen}</mockFocus.Provider></DreamsProvider>;
  };
  const settle = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

  beforeEach(async () => {
    jest.useFakeTimers();
    mockJournal = journal([1]);
    render(<App />);
    await settle(1_000);
    shown = [];
  });
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  it('shows every change with the write while it is in front', () => {
    act(() => {
      update({ journal: journal([2, 1]) });
      expect(shown).toEqual([expect.stringMatching(/^2\+1 ready/)]);
    });
  });

  it('does not hold up a write while hidden, and follows by itself just after', () => {
    act(() => update({ focused: false }));
    act(() => {
      const saving = { persistenceState: { status: 'saving', target: 'device' } };
      update({ journal: journal([2, 1], saving) });
      // Its actions changed: they reach the screen at once, with the journal it last saw.
      expect(addDream).toBe(mockJournal.addDream);
      expect(shown.every(value => value.startsWith('1 ready'))).toBe(true);
    });
    expect(shown.at(-1)).toMatch(/^2\+1 saving/);
  });

  it('never shows the old journal once in front again, even right after a write', () => {
    act(() => update({ focused: false }));
    act(() => {
      update({ journal: journal([2, 1]) });
      shown = [];
      update({ focused: true });
      expect(shown).toEqual([expect.stringMatching(/^2\+1 ready/)]);
    });
  });

  it('comes back with its picture resolved and its figures settled', async () => {
    act(() => update({ focused: false }));
    act(() => update({ journal: journal([4, 3, 2, 1]) }));
    await settle(2_000);
    const settled = '4+3+2+1 ready 4 file:///4.webp';
    expect(shown.at(-1)).toBe(settled);
    shown = [];
    act(() => update({ focused: true }));
    await settle(2_000);
    expect(shown.every(value => value === settled)).toBe(true);
  });

  it('lets go at once of the journal of an account that was left', () => {
    act(() => update({ focused: false }));
    act(() => {
      update({ journal: journal([], { loaded: false }) });
      expect(shown.at(-1)).toMatch(/^loading/);
    });
  });
});
