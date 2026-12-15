import { PROGRAM_IDS, PROGRAM_LENGTH, PROGRAM_SESSIONS, isProgramId, type ProgramId } from '@/content/programs';
import { SESSION_BY_ID } from '@/content/sessions';
import { isPractised } from '@/lib/audio';
import type { PracticeEntry } from '@/lib/types';

type ProgramDates = Partial<Record<ProgramId, string[]>>;

export type Programs = {
  version: 1;
  dates: ProgramDates;
  active: ProgramId | null;
  since: string | null;
  /** A snapshot of the bounded log at enrollment, resume or last credit. */
  seen: string[];
};

export const INITIAL_PROGRAMS: Programs = {
  version: 1, dates: {}, active: null, since: null, seen: [],
};

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export function readPrograms(value: unknown): Programs {
  if (value === undefined) return INITIAL_PROGRAMS;
  if (!value || typeof value !== 'object') throw new Error('Invalid programs');
  const data = value as Partial<Programs>;
  const { active, since, dates, seen } = data;
  if (data.version !== 1 || !dates || typeof dates !== 'object' || Array.isArray(dates) ||
      !Object.keys(dates).every(isProgramId) || !Array.isArray(seen) ||
      !seen.every(key => typeof key === 'string') ||
      Object.values(dates).some(days => !Array.isArray(days) || !days.every(isDate) || days.length > PROGRAM_LENGTH) ||
      (active === null ? since !== null :
        !isProgramId(active) || !isDate(since) || !dates[active] || dates[active].length >= PROGRAM_LENGTH)) {
    throw new Error('Invalid program progress');
  }
  const credited = Object.values(dates).flat();
  if (new Set(credited).size !== credited.length) throw new Error('Duplicate program dates');
  return value as Programs;
}

// Updates to the seconds of an existing listen must not make it a new practice.
// Older library rows predate listening IDs and are distinct by session and day.
const practiceKey = (entry: PracticeEntry) =>
  `${entry.sessionId}/${entry.listeningId ?? entry.dateISO}`;

export function didProgramToday(state: Programs, today: string) {
  return PROGRAM_IDS.some(id => state.dates[id]?.includes(today));
}

/** Practice order is append order. Missing days never reset an enrollment. */
export function creditPrograms(state: Programs, log: PracticeEntry[]): Programs {
  const { active, since } = state;
  if (!active || !since) return state;
  const seen = new Set(state.seen);
  const usedDays = new Set(Object.values(state.dates).flat());
  const previous = state.dates[active] ?? [];
  const completed = [...previous];
  for (const entry of log) {
    if (completed.length === PROGRAM_LENGTH) break;
    const sessionId = PROGRAM_SESSIONS[active][completed.length];
    if (entry.sessionId !== sessionId || !isDate(entry.dateISO) || entry.dateISO < since ||
        usedDays.has(entry.dateISO) || seen.has(practiceKey(entry)) ||
        !isPractised(entry.seconds, SESSION_BY_ID[sessionId].durationSec)) continue;
    completed.push(entry.dateISO);
    usedDays.add(entry.dateISO);
  }
  if (previous.length === completed.length) return state;
  const dates = { ...state.dates, [active]: completed };
  return completed.length === PROGRAM_LENGTH
    ? { ...INITIAL_PROGRAMS, dates }
    : { ...state, dates, seen: log.map(practiceKey) };
}

/** Switching pauses the previous program. Resume excludes listens made during the pause. */
export function selectProgram(
  state: Programs, next: ProgramId | null, log: PracticeEntry[], today: string
): Programs {
  const current = creditPrograms(state, log);
  if (next === current.active) return current;
  if (!next) return { ...INITIAL_PROGRAMS, dates: current.dates };
  const earned = current.dates[next] ?? [];
  if (earned.length === PROGRAM_LENGTH) return current;
  return {
    version: 1,
    active: next,
    since: today,
    dates: { ...current.dates, [next]: earned },
    seen: log.map(practiceKey),
  };
}
