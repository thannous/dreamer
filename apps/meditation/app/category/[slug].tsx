import type { ImageProps } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';

import { SessionCard } from '@/components/session/SessionCard';
import { Button } from '@/components/ui';
import { WorldPage } from '@/components/worlds/WorldPage';
import { getCategoryArtwork } from '@/constants/catalogArtwork';
import { CATEGORY_BY_SLUG, isCategorySlug } from '@/content/categories';
import { sessionsInCategory } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useWorld } from '@/context/WorldContext';
import { TID } from '@/lib/testIDs';
import type { TranslationKey } from '@/lib/i18n';

export default function CategoryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const { world } = useWorld();

  if (!slug || !isCategorySlug(slug)) {
    return (
      <WorldPage title={t('notFound.title')} back={{ fallbackHref: '/search' }}>
        <Button label={t('search.title')} onPress={() => router.replace('/search')} />
      </WorldPage>
    );
  }

  const category = CATEGORY_BY_SLUG[slug];
  const sessions = sessionsInCategory(slug);

  return (
    <WorldPage title={t(`category.${slug}.name` as TranslationKey)}
      subtitle={t('category.count', { count: sessions.length })} back={{ fallbackHref: '/search' }}
      painting={getCategoryArtwork(category.slug, world.appearance) as ImageProps['source']}
      paintingTestID="category.hero">
      {sessions.map((session) => (
        <SessionCard
          key={session.id}
          session={session}
          listContext="category"
          appearance={world.appearance}
          testID={
            session.id === 'dream-threshold'
              ? TID.Option.SessionDreamThreshold
              : `category.session.${session.id}`
          }
        />
      ))}
    </WorldPage>
  );
}
