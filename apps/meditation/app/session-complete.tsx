import { Image, type ImageProps } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Linking, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScopedTheme } from 'uniwind';

import { Button, Text } from '@/components/ui';
import { PaperTheme } from '@/constants/theme';
import { resolveAccessibleWorld } from '@/constants/worlds';
import { SESSION_BY_ID } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useSettings } from '@/context/SettingsContext';
import { useWorld } from '@/context/WorldContext';
import { useWorldPurchases } from '@/context/WorldPurchaseContext';
import { TID } from '@/lib/testIDs';
import { isPractised } from '@/lib/audio';

/** The Noctalia journal app, if it is installed; its store page otherwise. */
const NOCTALIA_DEEP_LINK = 'noctalia://recording';
const NOCTALIA_STORE = 'https://noctalia.app';

/** Paper ground with its transparent twin, for the night-to-paper fade. */
const PAPER = PaperTheme.background;
const PAPER_CLEAR = `${PAPER}00`;

/**
 * End of a session, and the one daylight moment of the practice: the world's
 * night stays at the top and dissolves into paper, the way the landing turns to
 * ivory at waking. Quiet by design: a congratulation screen with confetti would
 * undo the twenty minutes that came before it.
 */
export default function SessionCompleteScreen() {
  const { id, worldId: worldParam, listenedSec } = useLocalSearchParams<{
    id: string;
    worldId?: string;
    listenedSec?: string;
  }>();
  const router = useRouter();
  const { t } = useTranslation();
  const { reminders, loaded } = useSettings();
  const { height } = useWindowDimensions();
  const { world: selectedWorld } = useWorld();
  const { isWorldOwned } = useWorldPurchases();
  const world = resolveAccessibleWorld([worldParam, selectedWorld.id], isWorldOwned);

  const session = id ? SESSION_BY_ID[id] : undefined;

  // Legacy completion links have no playback measurement. Never mistake an
  // explicit zero (seeking directly to the end) for that older format.
  const measured = listenedSec === undefined ? session?.durationSec : Number(listenedSec);
  const seconds = measured && Number.isFinite(measured) ? Math.max(0, Math.floor(measured)) : 0;
  const credited = !!session && isPractised(seconds, session.durationSec);
  const duration = seconds % 60
    ? t('history.duration', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 })
    : t('common.minutes', { count: seconds / 60 });

  const openNoctalia = () => {
    // The sibling app may not be installed: opening its scheme then fails and
    // the site opens instead. Probing with canOpenURL would need the scheme
    // declared in the app manifest, and always answers no without it.
    Linking.openURL(NOCTALIA_DEEP_LINK).catch(() => Linking.openURL(NOCTALIA_STORE).catch(() => {}));
  };

  return (
    <ScopedTheme theme="light">
      <StatusBar style="dark" />
      <View className="flex-1 bg-ink">
        <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
          <ScrollView
            testID={TID.Screen.SessionComplete}
            contentContainerClassName="flex-grow justify-between px-gutter pb-4 pt-4"
            showsVerticalScrollIndicator={false}>
            <View className="gap-4">
              {/* The night the listener leaves, as a band that dissolves into
                  paper. No copy ever sits on it: its contrast depends on the world. */}
              <View
                accessible={false}
                className="-mx-gutter overflow-hidden"
                style={{ height: Math.round(height * 0.26) }}>
                <Image
                  accessible={false}
                  source={world.artwork.completion as ImageProps['source']}
                  contentFit="cover"
                  recyclingKey={`${world.id}-completion`}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={[PAPER, PAPER_CLEAR, PAPER_CLEAR, PAPER]}
                  locations={[0, 0.22, 0.6, 1]}
                  pointerEvents="none"
                  style={StyleSheet.absoluteFill}
                />
              </View>
              <Text variant="saga" accessibilityRole="header" maxFontSizeMultiplier={1.4}>
                {t(credited ? 'complete.title' : 'complete.partial')}
              </Text>
              {session ? (
                <Text variant="body" testID="complete.record">
                  {duration} · {t(world.nameKey)}
                </Text>
              ) : null}
              {session && !credited ? (
                <Text variant="bodySm">{t('complete.uncredited')}</Text>
              ) : null}
            </View>
            <View className="gap-3">
              <Button
                testID="btn.complete.home"
                label={t('complete.home')}
                onPress={() => router.dismissTo('/(drawer)/(tabs)')}
              />
              {credited && loaded && !reminders.enabled ? (
                <Button
                  testID="btn.complete.reminder"
                  variant="ghost"
                  size="md"
                  label={t('reminders.configure')}
                  onPress={() => router.push('/settings/reminders')}
                />
              ) : null}
              {session?.categorySlug === 'dream-prep' ? (
                <Button label={t('complete.dream.title')} variant="ghost" onPress={openNoctalia} />
              ) : null}
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    </ScopedTheme>
  );
}
