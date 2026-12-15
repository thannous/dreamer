import AsyncStorage from '@react-native-async-storage/async-storage';

import { PROGRAM_COPY, PROGRAM_IDS, PROGRAM_SESSIONS } from '@/content/programs';
import { SESSION_BY_ID } from '@/content/sessions';
import { creditPrograms, didProgramToday, INITIAL_PROGRAMS, readPrograms, selectProgram } from '@/lib/programs';
import { createProgramsStore } from '@/lib/programsStore';
import { SHIPPED_LANGUAGES, type PracticeEntry } from '@/lib/types';
import { StorageKey } from '@/services/storageService';

const first = '2026-12-13';
const second = '2026-12-14';
const last = '2026-12-21';
function entry(sessionId: string, listeningId: string, dateISO = first): PracticeEntry {
  return { sessionId, listeningId, dateISO, seconds: SESSION_BY_ID[sessionId].durationSec };
}

describe('Seven-day programs', () => {
  it('gradually extends the practice in each program, with an original ritual for each day', () => {
    const ids = PROGRAM_IDS.flatMap(id => PROGRAM_SESSIONS[id]);
    expect(new Set(ids).size).toBe(21);
    for (const id of PROGRAM_IDS) {
      const durations = PROGRAM_SESSIONS[id].map(key => SESSION_BY_ID[key].durationSec);
      expect(durations).toHaveLength(7);
      expect(durations[0]).toBe(300);
      expect(durations[6]).toBe(1200);
      expect(durations).toEqual([...durations].sort((a, b) => a - b));
    }
    for (const language of SHIPPED_LANGUAGES) {
      const copy = PROGRAM_COPY[language];
      const rituals = PROGRAM_IDS.flatMap(id => copy.rituals[id]);
      expect(new Set(rituals).size).toBe(21);
      expect(rituals.every(text => text.length > 10 && text.length <= 110)).toBe(true);
    }
  });

  it('ignores existing and extended listens, skips, out-of-order sessions and incomplete audio', () => {
    const [day1, day2] = PROGRAM_SESSIONS.night;
    const old = entry(day1, 'old');
    const active = selectProgram(INITIAL_PROGRAMS, 'night', [{ ...old, seconds: 270 }], first);
    const ignored = [old, entry(day1, 'earlier', '2026-12-12'), entry(day2, 'early'),
      { ...entry(day1, 'short'), seconds: 269 }];
    expect(creditPrograms(active, ignored)).toBe(active);
    const day = creditPrograms(active, [...ignored, { ...entry(day1, 'new'), seconds: 270 }]);
    expect(day.dates.night).toEqual([first]);
    expect(creditPrograms(day, [...ignored, entry(day1, 'new')])).toBe(day);
  });

  it('uses the recorded local date across midnight, with at most one credit even after a switch', () => {
    const one = entry(PROGRAM_SESSIONS.night[0], 'late');
    const two = entry(PROGRAM_SESSIONS.night[1], 'same-day');
    const active = selectProgram(INITIAL_PROGRAMS, 'night', [], first);
    const night = creditPrograms(active, [one, two]);
    expect(night.dates.night).toEqual([first]);
    const calm = selectProgram(night, 'calm', [one, two], first);
    const sameDay = entry(PROGRAM_SESSIONS.calm[0], 'same-day-calm');
    expect(creditPrograms(calm, [sameDay])).toBe(calm);
    const tomorrow = creditPrograms(calm, [sameDay, entry(PROGRAM_SESSIONS.calm[0], 'later', second)]);
    expect(tomorrow.dates).toEqual({ night: [first], calm: [second] });
    expect(didProgramToday(tomorrow, second)).toBe(true);
    expect(didProgramToday(tomorrow, last)).toBe(false);
  });

  it('retains the earned day but excludes practices during a pause, even on the resume date', () => {
    const [a, b] = PROGRAM_SESSIONS.focus;
    const active = selectProgram(INITIAL_PROGRAMS, 'focus', [], first);
    const paused = selectProgram(active, null, [entry(a, 'heard')], first);
    const history = [entry(b, 'paused', second)];
    expect(paused.active).toBeNull();
    expect(paused.dates.focus).toEqual([first]);
    expect(creditPrograms(paused, history)).toBe(paused);
    const resumed = selectProgram(readPrograms(JSON.parse(JSON.stringify(paused))), 'focus', history, second);
    expect(creditPrograms(resumed, history)).toBe(resumed);
    expect(creditPrograms(resumed, [...history, entry(b, 'fresh', last)]).dates.focus).toEqual([first, last]);
  });

  it.each(PROGRAM_IDS)('recovers all seven completed %s days on the next visit', id => {
    const active = selectProgram(INITIAL_PROGRAMS, id, [], first);
    const log = PROGRAM_SESSIONS[id].map((session, index) =>
      entry(session, String(index), `2026-12-${13 + index * 2}`));
    const completed = creditPrograms(active, log);
    expect(completed.dates[id]).toEqual(log.map(item => item.dateISO));
    expect(completed.active).toBeNull();
    expect(selectProgram(completed, id, log, last)).toBe(completed);
  });
});

describe('Program persistence', () => {
  it('restores a paused enrollment from local storage after restarting', async () => {
    const store = createProgramsStore();
    await store.load();
    await store.update(data => selectProgram(data, 'night', [], first));
    await store.update(data => selectProgram(data, null, [entry(PROGRAM_SESSIONS.night[0], 'ok')], first));
    const restored = createProgramsStore();
    await restored.load();
    expect(restored.snapshot().data).toEqual({ ...INITIAL_PROGRAMS, dates: { night: [first] } });
  });

  it('never overwrites an unread state and retries a failed write from confirmed progress', async () => {
    await AsyncStorage.setItem(StorageKey.programs, '{"version":99}');
    const store = createProgramsStore();
    await store.load();
    expect(store.snapshot().status).toBe('error');
    const start = () => store.update(data => selectProgram(data, 'night', [], first));
    await start();
    expect(await AsyncStorage.getItem(StorageKey.programs)).toBe('{"version":99}');
    await AsyncStorage.setItem(StorageKey.programs, JSON.stringify(INITIAL_PROGRAMS));
    await store.load();
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('Full'));
    await start();
    expect(store.snapshot()).toEqual({ status: 'error', data: INITIAL_PROGRAMS });
    await store.load();
    await start();
    expect(store.snapshot().data.active).toBe('night');
  });

  it('drops stale reads when settings erase data in flight', async () => {
    const store = createProgramsStore();
    const enrolled = selectProgram(INITIAL_PROGRAMS, 'night', [], first);
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(JSON.stringify(enrolled));
    const reading = store.load();
    store.reset();
    await reading;
    expect(store.snapshot()).toEqual({ status: 'ready', data: INITIAL_PROGRAMS });
  });
});
