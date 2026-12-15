import { getSessionPractice } from '@/content/sessionPractice';
import { SESSION_BY_ID, SESSIONS } from '@/content/sessions';
import {
  RESUME_MAX_RATIO,
  RESUME_MIN_RATIO,
  type DailyIntention,
  type MeditationSession,
  type SessionId,
  type SessionProgress,
} from '@/lib/types';

/**
 * Pure selection logic for the library. Kept out of the components so the rules
 * that decide what a user is shown can be tested without rendering anything.
 */

/** Stable 32-bit string hash. Same input, same session, on every device. */
function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Stable bounded index shared by deterministic editorial selectors. */
export function stableIndex(value: string, length: number): number {
  if (length <= 0) return 0;
  return hash(value) % length;
}

/** Keep the daily intention honest: never recommend a practice longer than the chosen pause. */
export function sessionsMatchingIntention(
  sessions: MeditationSession[],
  dailyIntentionMin?: DailyIntention | null
): MeditationSession[] {
  if (dailyIntentionMin == null) return sessions;

  const maxSec = dailyIntentionMin * 60;
  return sessions.filter((session) => session.durationSec <= maxSec);
}

export type ResumableSession = {
  session: MeditationSession;
  progress: SessionProgress;
  remainingSec: number;
};

/**
 * The session worth offering to resume: started, not finished, most recently
 * played. Below 5% there is nothing to come back to; above 95% it is done.
 */
export function resumableSession(
  progress: Record<SessionId, SessionProgress>
): ResumableSession | null {
  const candidates = Object.entries(progress)
    .map(([id, entry]) => ({ session: SESSION_BY_ID[id], progress: entry }))
    .filter(({ session, progress: entry }) => {
      if (!session) return false; // A session removed from the catalogue since.
      const ratio = entry.positionSec / session.durationSec;
      return ratio >= RESUME_MIN_RATIO && ratio <= RESUME_MAX_RATIO;
    })
    .sort((a, b) => b.progress.lastPlayedISO.localeCompare(a.progress.lastPlayedISO));

  const best = candidates[0];
  if (!best) return null;

  return {
    session: best.session,
    progress: best.progress,
    remainingSec: Math.max(0, best.session.durationSec - best.progress.positionSec),
  };
}

export type GreetingKey =
  | 'home.greeting.morning'
  | 'home.greeting.afternoon'
  | 'home.greeting.evening'
  | 'home.greeting.night';

/** The evening greeting matters most: this app is used after dark. */
export function greetingKey(hour: number): GreetingKey {
  if (hour >= 5 && hour < 12) return 'home.greeting.morning';
  if (hour >= 12 && hour < 18) return 'home.greeting.afternoon';
  if (hour >= 18 && hour < 23) return 'home.greeting.evening';
  return 'home.greeting.night';
}

/** Rounds up: a 90-second remainder is "2 min", never "1 min". */
export const toMinutes = (seconds: number): number => Math.max(1, Math.ceil(seconds / 60));

/** Keep the query as typed on screen, fold accents and keyboard punctuation only for matching. */
export function searchText(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe').replace(/ß/g, 'ss').replace(/[’‘]/g, "'").replace(/[,…]+/g, ' ').trim();
}

/** Bare minutes, localized units and combined searches such as “10 min anxiété”. */
export function sessionQuery(query: string) {
  const duration = /(?:^|[\s,])(\d{1,3})\s*(?:min(?:utes?|uten?|uti|utos?|s)?\.?|m)?(?=[\s,…]|$)/i;
  const match = duration.exec(query);
  return {
    minutes: match ? Number(match[1]) : null,
    text: match ? query.replace(duration, ' ').replace(/^[\s,…]+|[\s,…]+$/g, '') : query.trim(),
  };
}

export function searchSessions(
  query: string,
  translate: (key: string) => string,
  sessions: MeditationSession[] = SESSIONS,
  selectedMinutes: number | null = null
): MeditationSession[] {
  const { minutes, text } = sessionQuery(query);
  const length = minutes ?? selectedMinutes;
  const needle = searchText(text);
  if (!needle && length === null) return sessions;

  return sessions.filter((session) => {
    if (length !== null && session.durationSec !== length * 60) return false;
    if (!needle) return true;
    return [
      translate(`session.${session.id}.title`),
      translate(`session.${session.id}.description`),
      translate(`category.${session.categorySlug}.name`),
      translate(`session.method.${getSessionPractice(session.id).method}`),
    ].some(value => searchText(value).includes(needle));
  });
}
