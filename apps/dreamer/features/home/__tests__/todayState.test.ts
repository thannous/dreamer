import { describe, expect, it } from '@jest/globals';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

import {
  resolveHomeToday,
  resolveTodayState,
  type TodayDreamInput,
  type TodayStateInput,
} from '../todayState';

const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = Date.UTC(2026, 7, 28, 10);
const YESTERDAY = TODAY - DAY_MS;

const localDateKey = (timestamp: number): string => {
  const date = new Date(timestamp);
  const year = date.getUTCFullYear();
  const month = `${date.getUTCMonth() + 1}`.padStart(2, '0');
  const day = `${date.getUTCDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const yesterdayDream: TodayDreamInput = {
  id: 27,
  createdAt: YESTERDAY,
  isAnalyzed: true,
  isExplored: true,
};

const unanalyzedToday: TodayDreamInput = {
  id: 28,
  createdAt: TODAY,
  isAnalyzed: false,
};

const analyzedToday: TodayDreamInput = {
  id: 29,
  date: TODAY,
  isAnalyzed: true,
  isExplored: false,
};

const exploredToday: TodayDreamInput = {
  id: 30,
  createdAt: TODAY,
  isAnalyzed: true,
  isExplored: true,
};

function input(overrides: Partial<TodayStateInput> = {}): TodayStateInput {
  return {
    now: TODAY,
    localDateKey,
    hasDraft: false,
    dreams: [],
    ...overrides,
  };
}

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
type Expect<T extends true> = T;

// Exported compile-time assertions preserve the closed public type contracts.
export type TodayActionIsDiscriminated = Expect<
  Equal<
    import('../todayState').TodayAction,
    | { kind: 'resume_recording' }
    | { kind: 'start_capture' }
    | { kind: 'open_dream'; dreamId: number }
    | { kind: 'open_journal' }
  >
>;
export type TodayReasonIsClosed = Expect<
  Equal<
    import('../todayState').TodayReason,
    | 'saved_draft'
    | 'first_use'
    | 'no_dream_today'
    | 'today_dream_unanalyzed'
    | 'today_dream_unexplored'
    | 'today_complete'
  >
>;

function dreamIdOf(action: import('../todayState').TodayAction): number | undefined {
  switch (action.kind) {
    case 'open_dream':
      return action.dreamId;
    case 'resume_recording':
    case 'start_capture':
    case 'open_journal':
      return undefined;
  }
}

describe('resolveTodayState priority table', () => {
  it('lets a saved draft beat an existing today dream', () => {
    const result = resolveTodayState(
      input({
        hasDraft: true,
        dreams: [analyzedToday],
      })
    );

    expect(result).toEqual({
      id: 'draft_resume',
      action: { kind: 'resume_recording' },
      reason: 'saved_draft',
    });
    expect(dreamIdOf(result.action)).toBeUndefined();
  });

  it('treats first use as empty capture, never account or paywall', () => {
    expect(resolveTodayState(input())).toEqual({
      id: 'empty',
      action: { kind: 'start_capture' },
      reason: 'first_use',
    });
  });

  it('continues an unanalyzed today dream before asking for a new capture', () => {
    const result = resolveTodayState(
      input({ dreams: [yesterdayDream, unanalyzedToday] })
    );

    expect(result).toEqual({
      id: 'continue_today',
      action: { kind: 'open_dream', dreamId: 28 },
      reason: 'today_dream_unanalyzed',
    });
    expect(dreamIdOf(result.action)).toBe(28);
  });

  it('marks capture due on a silent day that already has a journal', () => {
    expect(resolveTodayState(input({ dreams: [yesterdayDream] }))).toEqual({
      id: 'capture_due',
      action: { kind: 'start_capture' },
      reason: 'no_dream_today',
    });
  });

  it('offers optional deepen when today is analyzed but not explored', () => {
    const result = resolveTodayState(input({ dreams: [analyzedToday] }));

    expect(result).toEqual({
      id: 'optional_deepen',
      action: { kind: 'open_dream', dreamId: 29 },
      reason: 'today_dream_unexplored',
    });
    expect(dreamIdOf(result.action)).toBe(29);
  });

  it('rests after a completed today dream instead of competing with streak or catalogue', () => {
    const result = resolveTodayState(input({ dreams: [exploredToday] }));

    expect(result).toEqual({
      id: 'rest',
      action: { kind: 'open_journal' },
      reason: 'today_complete',
    });
    expect(dreamIdOf(result.action)).toBeUndefined();
  });

  it('resets at local midnight without carrying yesterday rest into today', () => {
    const beforeMidnight = resolveTodayState(
      input({
        now: Date.UTC(2026, 7, 27, 23, 59),
        dreams: [yesterdayDream],
      })
    );
    const afterMidnight = resolveTodayState(
      input({
        now: Date.UTC(2026, 7, 28, 0, 0),
        dreams: [yesterdayDream],
      })
    );

    expect(beforeMidnight).toEqual({
      id: 'rest',
      action: { kind: 'open_journal' },
      reason: 'today_complete',
    });
    expect(afterMidnight).toEqual({
      id: 'capture_due',
      action: { kind: 'start_capture' },
      reason: 'no_dream_today',
    });
  });
});

describe('the home hero’s dream and CTA', () => {
  const dream = (id: number): DreamAnalysis => ({
    id, transcript: 'A garden', title: 'Garden', interpretation: '',
    shareableQuote: '', imageUrl: '', chatHistory: [], dreamType: 'Symbolic Dream',
  });

  it('does not date a remembered dream by its entry time or let it replace last night', () => {
    const memory = { ...dream(TODAY + 1), memory: { origin: 'remembered' as const, approximatePeriod: 'childhood' as const } };
    const recent = { ...dream(TODAY), memory: { recurring: true } };
    expect(resolveHomeToday([memory], TODAY, false)).toMatchObject({
      state: { id: 'capture_due' }, featuredDream: null,
    });
    expect(resolveTodayState(input({ dreams: [memory] })).id).toBe('capture_due');
    expect(resolveHomeToday([memory, recent], TODAY, false).featuredDream).toBe(recent);
  });

  it.each(['2026-03-29', '2026-10-25'])('uses local calendar midnights on %s', (date: string) => {
    const now = new Date(date + 'T09:00:00').getTime();
    const midnight = new Date(date + 'T00:00:00');
    const start = midnight.getTime();
    const end = midnight.setDate(midnight.getDate() + 1);
    const first = dream(start);
    const last = dream(end - 1);
    const outside = [dream(end), dream(start - 1), dream(NaN), dream(Infinity)];
    expect(resolveHomeToday(outside, now, false)).toEqual({
      state: { id: 'capture_due', reason: 'no_dream_today', action: { kind: 'start_capture' } },
      featuredDream: null,
    });
    expect(resolveHomeToday([first, ...outside], now, false).featuredDream).toBe(first);
    const duplicate = { ...last, title: 'Another dream' };
    const result = resolveHomeToday([outside[0], last, ...outside.slice(1), first, duplicate], now, false);
    expect(result.featuredDream).toBe(last);
    expect(result.state.action).toEqual({ kind: 'open_dream', dreamId: last.id });
  });

  it('only reads the selected dream’s conversation and hides its painting when a draft takes priority', () => {
    const historical = dream(TODAY - DAY_MS);
    Object.defineProperty(historical, 'chatHistory', { get() { throw new Error('Old chat was read'); } });
    const last = { ...dream(TODAY), isAnalyzed: true, analyzedAt: TODAY, interpretation: 'A reading', explorationStartedAt: TODAY };
    const journal = [historical, last];
    expect(resolveHomeToday(journal, TODAY, false)).toEqual({
      state: { id: 'rest', reason: 'today_complete', action: { kind: 'open_journal' } },
      featuredDream: last,
    });
    expect(resolveHomeToday(journal, TODAY, true)).toEqual({
      state: { id: 'draft_resume', reason: 'saved_draft', action: { kind: 'resume_recording' } },
      featuredDream: null,
    });
  });
});
