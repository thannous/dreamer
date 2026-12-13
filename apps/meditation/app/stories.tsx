import React from 'react';
import { ScrollView, View } from 'react-native';

import { SessionCard } from '@/components/session/SessionCard';
import { BackLink, Text } from '@/components/ui';
import { WorldScene } from '@/components/worlds';
import { Themes } from '@/constants/theme';
import { STORIES } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useWorld } from '@/context/WorldContext';

export default function StoriesScreen() {
  const { world } = useWorld();
  const { t } = useTranslation();
  return (
    <WorldScene world={world} artwork="journey" quietGround video="sleep">
      <BackLink label={t('common.back')} fallbackHref="/(drawer)/(tabs)"
        iconColor={Themes[world.appearance].accentText} className="self-start px-gutter py-2" />
      <ScrollView testID="screen.stories" contentContainerClassName="px-gutter pb-32 pt-2">
        <View className="w-full max-w-md gap-4 self-center">
          <Text variant="h1" accessibilityRole="header">{t('studio.stories')}</Text>
          {STORIES.map(story => (
            <SessionCard key={story.id} session={story} appearance={world.appearance} variant="feature"
              testID={`btn.stories.${story.id}`} listContext="category" />
          ))}
        </View>
      </ScrollView>
    </WorldScene>
  );
}
