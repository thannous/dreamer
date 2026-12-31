import React from 'react';

import { SessionCard } from '@/components/session/SessionCard';
import { WorldPage } from '@/components/worlds/WorldPage';
import { STORIES } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useWorld } from '@/context/WorldContext';

export default function StoriesScreen() {
  const { world } = useWorld();
  const { t } = useTranslation();
  return (
    <WorldPage testID="screen.stories" title={t('studio.stories')} contentClassName="gap-8">
      {STORIES.map(story => (
        <SessionCard key={story.id} session={story} appearance={world.appearance} variant="plate"
          testID={`btn.stories.${story.id}`} listContext="category" />
      ))}
    </WorldPage>
  );
}
