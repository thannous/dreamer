import { useRouter } from 'expo-router';
import React from 'react';

import { Doors } from '@/components/page';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import type { ThemeMode } from '@/constants/theme';
import { PROGRAM_COPY, PROGRAM_LENGTH, PROGRAM_SESSIONS } from '@/content/programs';
import { useTranslation } from '@/context/LanguageContext';
import { usePrograms } from '@/hooks/usePrograms';

/** The rest of the practice, behind three painted doors. */
export function HomeDoors({ appearance }: { appearance: ThemeMode }) {
  const router = useRouter();
  const { t, language } = useTranslation();
  const { data: { active, dates } } = usePrograms();
  const copy = PROGRAM_COPY[language];
  const count = active ? dates[active]?.length ?? 0 : 0;
  // A week already under way shows its next day; otherwise, a first evening.
  const programSession = PROGRAM_SESSIONS[active ?? 'night'][Math.min(count, PROGRAM_LENGTH - 1)];

  return (
    <Doors title={t('home.discover')} doors={[
      {
        key: 'programs',
        title: copy.collection,
        detail: active ? `${copy.titles[active]} · ${count}/${PROGRAM_LENGTH}` : copy.duration,
        artwork: getSessionArtwork(programSession, appearance),
        testID: 'btn.programs.open',
        onPress: () => router.push('/programs'),
      },
      {
        key: 'stories',
        title: t('studio.stories'),
        artwork: getSessionArtwork('story-forest'),
        testID: 'btn.home.stories.open',
        onPress: () => router.push('/stories'),
      },
      {
        key: 'studio',
        title: t('studio.timer'),
        artwork: getSessionArtwork('free-10'),
        testID: 'btn.home.studio.open',
        onPress: () => router.push('/studio'),
      },
    ]} />
  );
}
