import React from 'react';

import { Text } from '@/components/ui';
import { useTranslation } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';
import type { MeditationSession } from '@/lib/types';

/** One gesture to try, in the quiet italic the journal keeps for a dream's own words. */
export function PracticeCue({ session, testID }: { session: MeditationSession; testID?: string }) {
  const { t } = useTranslation();
  return (
    <Text testID={testID} variant="quote" className="text-center">
      {t(`session.${session.id}.cue` as TranslationKey)}
    </Text>
  );
}
