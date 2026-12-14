import type { CategorySlug, MeditationSession, SessionId } from '@/lib/types';

import { CATEGORY_BY_SLUG } from './categories';

/**
 * The catalogue is static and typed, bundled with the app — like the template
 * this is modelled on, there is no content backend. Titles, descriptions and
 * benefits are i18n keys (`session.<id>.title`), never literals.
 *
 * 24 curated practices, plus stories and a timer outside the editorial selection. Access is resolved by the
 * app's subscription and world-ownership policies.
 *
 * PlayerContext builds the timed session from the selected world's bundled
 * sound layers in worldSounds.ts; audio sources do not live in this catalogue.
 */
export const SESSIONS: MeditationSession[] = [
  {
    id: 'sleep-descent',
    categorySlug: 'sleep',
    durationSec: 600,
    benefitCount: 3,
    isPremium: false,
    accent: CATEGORY_BY_SLUG['sleep'].accent,
  },
  {
    id: 'sleep-quick-fall',
    categorySlug: 'sleep',
    durationSec: 300,
    benefitCount: 3,
    isPremium: false,
    accent: CATEGORY_BY_SLUG['sleep'].accent,
  },
  {
    id: 'sleep-body-scan',
    categorySlug: 'sleep',
    durationSec: 1200,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['sleep'].accent,
  },
  {
    id: 'sleep-night-return',
    categorySlug: 'sleep',
    durationSec: 900,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['sleep'].accent,
  },
  {
    id: 'stress-shoulders',
    categorySlug: 'stress',
    durationSec: 300,
    benefitCount: 3,
    isPremium: false,
    accent: CATEGORY_BY_SLUG['stress'].accent,
  },
  {
    id: 'stress-unclench',
    categorySlug: 'stress',
    durationSec: 600,
    benefitCount: 3,
    isPremium: false,
    accent: CATEGORY_BY_SLUG['stress'].accent,
  },
  {
    id: 'stress-day-close',
    categorySlug: 'stress',
    durationSec: 900,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['stress'].accent,
  },
  {
    id: 'stress-storm',
    categorySlug: 'stress',
    durationSec: 1200,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['stress'].accent,
  },
  {
    id: 'focus-morning',
    categorySlug: 'focus',
    durationSec: 300,
    benefitCount: 3,
    isPremium: false,
    accent: CATEGORY_BY_SLUG['focus'].accent,
  },
  {
    id: 'focus-one-thing',
    categorySlug: 'focus',
    durationSec: 600,
    benefitCount: 3,
    isPremium: false,
    accent: CATEGORY_BY_SLUG['focus'].accent,
  },
  {
    id: 'focus-thread',
    categorySlug: 'focus',
    durationSec: 600,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['focus'].accent,
  },
  {
    id: 'focus-deep',
    categorySlug: 'focus',
    durationSec: 1200,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['focus'].accent,
  },
  {
    id: 'anxiety-ground',
    categorySlug: 'anxiety',
    durationSec: 300,
    benefitCount: 3,
    isPremium: false,
    accent: CATEGORY_BY_SLUG['anxiety'].accent,
  },
  {
    id: 'anxiety-wave',
    categorySlug: 'anxiety',
    durationSec: 600,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['anxiety'].accent,
  },
  {
    id: 'anxiety-chest',
    categorySlug: 'anxiety',
    durationSec: 900,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['anxiety'].accent,
  },
  {
    id: 'anxiety-evening',
    categorySlug: 'anxiety',
    durationSec: 1200,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['anxiety'].accent,
  },
  {
    id: 'gratitude-three',
    categorySlug: 'gratitude',
    durationSec: 300,
    benefitCount: 3,
    isPremium: false,
    accent: CATEGORY_BY_SLUG['gratitude'].accent,
  },
  {
    id: 'gratitude-people',
    categorySlug: 'gratitude',
    durationSec: 600,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['gratitude'].accent,
  },
  {
    id: 'gratitude-ordinary',
    categorySlug: 'gratitude',
    durationSec: 900,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['gratitude'].accent,
  },
  {
    id: 'gratitude-year',
    categorySlug: 'gratitude',
    durationSec: 1200,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['gratitude'].accent,
  },
  {
    id: 'dream-threshold',
    categorySlug: 'dream-prep',
    durationSec: 600,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['dream-prep'].accent,
  },
  {
    id: 'dream-recall',
    categorySlug: 'dream-prep',
    durationSec: 300,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['dream-prep'].accent,
  },
  {
    id: 'dream-question',
    categorySlug: 'dream-prep',
    durationSec: 900,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['dream-prep'].accent,
  },
  {
    id: 'dream-lucid',
    categorySlug: 'dream-prep',
    durationSec: 1200,
    benefitCount: 3,
    isPremium: true,
    accent: CATEGORY_BY_SLUG['dream-prep'].accent,
  },
];

export const STORY_IDS = ['story-forest', 'story-tide'] as const;
export const TIMER_MAX_MINUTES = 60;
export const isFreeTimer = (id: string) => /^free-([1-9]|[1-5][0-9]|60)$/.test(id);
export const isStory = (id: string) => STORY_IDS.some(story => story === id);

// Only the 24 curated practices participate in the editorial goals. The other
// entries still share the normal playback, accessibility and history pipeline.
function extraSession(id: string, minutes: number, categorySlug: CategorySlug): MeditationSession {
  return {
    id, categorySlug, durationSec: minutes * 60, benefitCount: 0,
    isPremium: false, accent: CATEGORY_BY_SLUG[categorySlug].accent,
  };
}
export const STORIES = STORY_IDS.map(id => extraSession(id, 5, 'sleep'));
const timers = Array.from({ length: TIMER_MAX_MINUTES }, (_, index) =>
  extraSession(`free-${index + 1}`, index + 1, 'focus')
);
export const SESSION_BY_ID: Record<SessionId, MeditationSession> = [...SESSIONS, ...STORIES, ...timers].reduce(
  (acc, session) => ({ ...acc, [session.id]: session }),
  {} as Record<SessionId, MeditationSession>
);

export const sessionsInCategory = (slug: CategorySlug): MeditationSession[] =>
  SESSIONS.filter((session) => session.categorySlug === slug);
