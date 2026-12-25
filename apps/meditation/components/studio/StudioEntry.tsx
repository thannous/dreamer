import { useRouter } from 'expo-router';
import React from 'react';

import { PaintedRow } from '@/components/page';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { useTranslation } from '@/context/LanguageContext';

/** Stories and the free timer close the catalogue, as two more rows of it. */
export function StudioEntry() {
  const router = useRouter();
  const { t } = useTranslation();
  return (
    <>
      <PaintedRow testID="btn.search.stories.open" title={t('studio.stories')}
        accessibilityLabel={t('studio.stories')} artwork={getSessionArtwork('story-forest')}
        onPress={() => router.push('/stories')} />
      <PaintedRow testID="btn.search.studio.open" title={t('studio.timer')}
        accessibilityLabel={t('studio.timer')} artwork={getSessionArtwork('free-10')}
        onPress={() => router.push('/studio')} />
    </>
  );
}
