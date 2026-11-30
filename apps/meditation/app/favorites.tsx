import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyIllustration } from '@/components/atmosphere/EmptyIllustration';
import { WorldPage } from '@/components/worlds/WorldPage';
import { SessionCard } from '@/components/session/SessionCard';
import { BackLink, Button, Card, Text } from '@/components/ui';
import { SESSION_BY_ID } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useLibraryMetadata } from '@/context/LibraryContext';
import { useWorld } from '@/context/WorldContext';

export default function FavoritesScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { favorites } = useLibraryMetadata();
  const { world } = useWorld();
  const insets = useSafeAreaInsets();

  // Saved ids are filtered through the catalogue: an id left over from a
  // removed session must not render an empty row.
  const sessions = useMemo(
    () => favorites.map((id) => SESSION_BY_ID[id]).filter(Boolean),
    [favorites]
  );

  return (
    <WorldPage edges={['top']}>
      <BackLink label={t('common.back')} className="px-gutter pb-2 pt-2" />

      <ScrollView
        contentContainerClassName="px-gutter pt-4 gap-6"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 32 }}
        showsVerticalScrollIndicator={false}>
        <View className="gap-3">
          <Text variant="h1">{t('favorites.title')}</Text>
        </View>

        {sessions.length === 0 ? (
          <Card>
            <View className="items-center gap-3 py-6">
              <EmptyIllustration name="saved" />
              <Text variant="h3" className="text-center">
                {t('favorites.empty.title')}
              </Text>
              <Button
                label={t('favorites.empty.cta')}
                variant="secondary"
                className="mt-4"
                onPress={() => router.push('/search')}
              />
            </View>
          </Card>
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
      </ScrollView>
    </WorldPage>
  );
}
