import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { View } from 'react-native';

import { EmptyIllustration } from '@/components/atmosphere/EmptyIllustration';
import { WorldPage } from '@/components/worlds/WorldPage';
import { SessionCard } from '@/components/session/SessionCard';
import { Button, Text } from '@/components/ui';
import { SESSION_BY_ID } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useLibraryMetadata } from '@/context/LibraryContext';
import { useWorld } from '@/context/WorldContext';

export default function FavoritesScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { favorites } = useLibraryMetadata();
  const { world } = useWorld();

  // Saved ids are filtered through the catalogue: an id left over from a
  // removed session must not render an empty row.
  const sessions = useMemo(
    () => favorites.map((id) => SESSION_BY_ID[id]).filter(Boolean),
    [favorites]
  );

  return (
    <WorldPage title={t('favorites.title')}>
      {sessions.length === 0 ? (
        <View className="items-center gap-3 py-6">
          <EmptyIllustration name="saved" />
          <Text variant="h2" className="text-center">
            {t('favorites.empty.title')}
          </Text>
          <Button
            label={t('favorites.empty.cta')}
            className="mt-2 self-stretch"
            arrow
            onPress={() => router.push('/search')}
          />
        </View>
      ) : (
        sessions.map((session) => (
          <SessionCard
            key={session.id}
            session={session}
            listContext="saved"
            appearance={world.appearance}
            testID={`favorites.session.${session.id}`}
          />
        ))
      )}
    </WorldPage>
  );
}
