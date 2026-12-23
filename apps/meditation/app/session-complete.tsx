import type { ImageProps } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Linking, View } from 'react-native';

import { PaintedPage } from '@/components/page';
import { Button, Text } from '@/components/ui';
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

/**
 * End of a session, and the one daylight moment of the practice: the world's
 * night becomes a watercolour on paper, the way the landing turns to ivory at
 * waking. Quiet by design: a congratulation screen with confetti would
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
  const { world: selectedWorld } = useWorld();
  const { isWorldOwned } = useWorldPurchases();
  const world = resolveAccessibleWorld([worldParam, selectedWorld.id], isWorldOwned);

  // The night just left is a picture on the morning's paper, whatever its world.
  const waking = { ...world, appearance: 'light' as const };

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
    <PaintedPage
      hero
      back={false}
      world={waking}
      painting={world.artwork.completion as ImageProps['source']}
      title={t(credited ? 'complete.title' : 'complete.partial')}
      testID={TID.Screen.SessionComplete}
      contentClassName="gap-2"
      footer={(
        <View className="gap-2">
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
      )}>
      {session ? (
        <Text variant="quote" className="text-center" testID="complete.record">
          {duration} · {t(world.nameKey)}
        </Text>
      ) : null}
      {session && !credited ? (
        <Text variant="bodySm" className="text-center">{t('complete.uncredited')}</Text>
      ) : null}
    </PaintedPage>
  );
}
