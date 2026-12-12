import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, ScrollView, View, useWindowDimensions } from 'react-native';

import { WorldPage } from '@/components/worlds/WorldPage';
import { ArtworkGlassPanel, BackLink, Button, Chip, IconSymbol, Text, TextField } from '@/components/ui';
import { Themes } from '@/constants/theme';
import { useTranslation } from '@/context/LanguageContext';
import { useOnboarding } from '@/context/OnboardingContext';
import { usePlayerCommands } from '@/context/PlayerContext';
import { useSettings } from '@/context/SettingsContext';
import { useWorld } from '@/context/WorldContext';
import type { TranslationKey } from '@/lib/i18n';
import { DAILY_INTENTIONS, PRACTICE_GOALS } from '@/lib/types';
import { cancelAll } from '@/services/notificationService';
import { clearAll } from '@/services/storageService';

export default function AccountScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { world } = useWorld();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 360;
  const { profile, setProfile } = useSettings();
  const { state, update, reset } = useOnboarding();
  const { close: closePlayer } = usePlayerCommands();
  const [name, setName] = useState(profile.displayName);

  const pickPhoto = async () => {
    // No permission prompt needed for the modern picker: the OS sheet hands
    // back a single image without granting library access.
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled && result.assets[0]) {
      await setProfile({ avatarUri: result.assets[0].uri });
    }
  };

  const eraseEverything = () => {
    Alert.alert(t('account.reset.confirm'), t('account.reset.body'), [
      { text: t('account.reset.cancel'), style: 'cancel' },
      {
        text: t('account.reset.confirmed'),
        style: 'destructive',
        onPress: async () => {
          // A session still playing would write its progress back after the erase.
          closePlayer();
          // The daily reminder lives in the OS schedule, not in storage.
          await cancelAll().catch(() => {});
          await clearAll();
          await reset();
          router.replace('/welcome');
        },
      },
    ]);
  };

  return (
    <WorldPage edges={['top']}>
      <BackLink label={t('common.back')} className="px-gutter pt-2" />

      <ScrollView
        contentContainerClassName="px-gutter pb-16 pt-2 gap-6"
        showsVerticalScrollIndicator={false}>
        <View className="gap-3">
          <Text variant="h1">{t('account.title')}</Text>
          <Text variant="bodySm">{t('account.subtitle')}</Text>
        </View>

        <ArtworkGlassPanel appearance={world.appearance} contentStyle={{ gap: 16, padding: 16 }}>
          <View className={stacked ? 'gap-3' : 'flex-row items-center gap-4'}>
            <View className="h-16 w-16 items-center justify-center self-center overflow-hidden rounded-full border border-hairline bg-ink-panel">
              {profile.avatarUri ? (
                <Image source={{ uri: profile.avatarUri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              ) : <IconSymbol name="person" size={28} color={Themes[world.appearance].accentText} />}
            </View>
            <View className={stacked ? 'gap-2' : 'flex-1 gap-2'}>
              <Button label={t('account.photo.choose')} labelVariant="label" size="md" variant="secondary" onPress={pickPhoto} />
              {profile.avatarUri ? (
                <Button
                  label={t('account.photo.remove')}
                  size="md"
                  labelVariant="label"
                  variant="ghost"
                  onPress={() => setProfile({ avatarUri: null })}
                />
              ) : null}
            </View>
          </View>
          <TextField
            label={t('account.name')}
            value={name}
            onChangeText={setName}
            onBlur={() => setProfile({ displayName: name.trim() })}
            placeholder={t('account.name.placeholder')}
            autoCapitalize="words"
          />
        </ArtworkGlassPanel>

        <ArtworkGlassPanel appearance={world.appearance} testID="account.preferences"
          contentStyle={{ gap: 12, padding: 16 }}>
          <Text variant="h2">{t('account.preferences')}</Text>
          <Text variant="overline">{t('account.goals')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {PRACTICE_GOALS.map((goal) => (
              <Chip
                key={goal}
                className="min-h-12 max-w-full"
                label={t(`onboarding.goals.${goal}` as TranslationKey)}
                selected={state.goals.includes(goal)}
                accessibilityLabel={t(`onboarding.goals.${goal}` as TranslationKey)}
                onPress={() => {
                  void update((current) => ({
                    goals: current.goals.includes(goal)
                      ? current.goals.filter((item) => item !== goal)
                      : [...current.goals, goal],
                  }));
                }}
              />
            ))}
          </View>
          <Text variant="overline" className="mt-2">{t('onboarding.intention.title')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {DAILY_INTENTIONS.map((minutes) => (
              <Chip
                key={minutes}
                className="min-h-12"
                label={t('onboarding.intention.minutes', { count: minutes })}
                selected={state.dailyIntentionMin === minutes}
                accessibilityLabel={t('onboarding.intention.minutes', { count: minutes })}
                onPress={() => {
                  void update({ dailyIntentionMin: minutes });
                }}
              />
            ))}
          </View>
        </ArtworkGlassPanel>

        <Button label={t('account.reset')} variant="ghost" onPress={eraseEverything} />
      </ScrollView>
    </WorldPage>
  );
}
