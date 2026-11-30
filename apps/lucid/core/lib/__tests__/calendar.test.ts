import {
  buildLucidProgramCalendar,
  getLucidLocalDateKey,
} from '@/apps/lucid/core/lib/calendar';

describe('Lucid program calendar', () => {
  it('spaces sessions from the selected weekly rhythm without DST-sensitive milliseconds', () => {
    expect(
      buildLucidProgramCalendar({
        startDateKey: '2026-03-27',
        todayDateKey: '2026-03-29',
        sessionCount: 7,
        weeklyTarget: 3,
        completedSessionCount: 1,
      })
    ).toEqual([
      { session: 1, dateKey: '2026-03-27', status: 'completed' },
      { session: 2, dateKey: '2026-03-29', status: 'today' },
      { session: 3, dateKey: '2026-03-31', status: 'upcoming' },
      { session: 4, dateKey: '2026-04-03', status: 'upcoming' },
      { session: 5, dateKey: '2026-04-05', status: 'upcoming' },
      { session: 6, dateKey: '2026-04-07', status: 'upcoming' },
      { session: 7, dateKey: '2026-04-10', status: 'upcoming' },
    ]);
  });

  it('leaves missed sessions available rather than compressing the plan', () => {
    const calendar = buildLucidProgramCalendar({
      startDateKey: '2026-08-01',
      todayDateKey: '2026-08-10',
      sessionCount: 3,
      weeklyTarget: 2,
      completedSessionCount: 0,
    });

    expect(calendar.map((entry) => entry.status)).toEqual([
      'available',
      'available',
      'available',
    ]);
  });

  const validInput = {
    startDateKey: '2026-03-01',
    todayDateKey: '2026-03-01',
    sessionCount: 7,
    weeklyTarget: 3,
    completedSessionCount: 0,
  };

  it('accepts the inclusive bounds 1 and 365 sessions, 1 and 7 per week', () => {
    for (const bounds of [
      { sessionCount: 1, weeklyTarget: 1 },
      { sessionCount: 365, weeklyTarget: 7 },
    ]) {
      expect(buildLucidProgramCalendar({ ...validInput, ...bounds })).toHaveLength(bounds.sessionCount);
    }
  });

  it.each([
    ['an impossible start date', { startDateKey: '2026-02-30' }],
    ['an impossible today date', { todayDateKey: '2026-13-01' }],
    ['zero sessions', { sessionCount: 0 }],
    ['366 sessions', { sessionCount: 366 }],
    ['a fractional session count', { sessionCount: 7.5 }],
    ['a weekly target of 0', { weeklyTarget: 0 }],
    ['a weekly target of 8', { weeklyTarget: 8 }],
    ['a fractional weekly target', { weeklyTarget: 2.5 }],
    ['a negative completed count', { completedSessionCount: -1 }],
    ['a fractional completed count', { completedSessionCount: 1.5 }],
  ])('rejects invalid date keys and bounds: %s', (_label, override) => {
    expect(buildLucidProgramCalendar({ ...validInput, ...override })).toEqual([]);
  });

  it('formats a local timestamp as its local date key', () => {
    expect(getLucidLocalDateKey(new Date(2026, 7, 13).getTime())).toBe('2026-08-13');
  });
});
