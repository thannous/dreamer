import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { MeltedPainting, PaintedRow } from '@/components/page';
import { Text } from '@/components/ui';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import type { ThemeMode } from '@/constants/theme';
import { isFreeTimer, isStory } from '@/content/sessions';
import { getSessionPractice } from '@/content/sessionPractice';
import { useLibraryMetadata } from '@/context/LibraryContext';
import { useTranslation } from '@/context/LanguageContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { usePressMotion } from '@/hooks/usePressMotion';
import type { TranslationKey } from '@/lib/i18n';
import { toMinutes } from '@/lib/library';
import type { MeditationSession } from '@/lib/types';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = {
  session: MeditationSession;
  /** `row` for lists; `plate` shows the painting large, for a shelf of two or three. */
  variant?: 'row' | 'plate';
  appearance?: ThemeMode;
  testID?: string;
  listContext?: 'catalogue' | 'category' | 'saved';
};

export function SessionCard({ session, variant = 'row', appearance, testID, listContext = 'catalogue' }: Props) {
  const router = useRouter();
  const { t } = useTranslation();
  const { favorites } = useLibraryMetadata();
  const { subscriptionsEnabled = true, isPlus } = useSubscription();
  const { style, handlePressIn, handlePressOut } = usePressMotion({ surface: 'card' });

  const title = t(`session.${session.id}.title` as TranslationKey);
  const minutes = toMinutes(session.durationSec);
  const category = t(`category.${session.categorySlug}.name` as TranslationKey);
  const practice = getSessionPractice(session.id);
  const method = isStory(session.id) ? t('studio.guided') : isFreeTimer(session.id) ? t('studio.timer')
    : t(`session.method.${practice.method}` as TranslationKey);
  const methodLabel = t('session.method.label', { method });
  const benefits = Array.from({ length: session.benefitCount }, (_, index) =>
    t(`session.${session.id}.benefit.${index + 1}` as TranslationKey)
  );
  const unlockedPremium = session.isPremium && isPlus;
  const premiumLocked = session.isPremium && subscriptionsEnabled && !unlockedPremium;
  // With subscriptions off nothing is sold as Plus, so « Free » on every card
  // says nothing: the badge only appears when it tells two kinds apart.
  const accessLabel = !subscriptionsEnabled
    ? null
    : session.isPremium
      ? unlockedPremium
        ? t('paywall.active.title')
        : t('common.plus')
      : t('common.free');
  const saved = favorites.includes(session.id);
  const savedLabel = saved
    ? premiumLocked
      ? t('session.saved.locked')
      : t('session.favorite.remove')
    : null;
  const duration = t('common.minutes', { count: minutes });
  const durationMeta = listContext === 'catalogue' ? `${duration} · ${category}` : duration;
  const savedList = listContext === 'saved';
  const artwork = getSessionArtwork(session.id, appearance);
  const accessibilityLabel = [title, durationMeta, savedList ? null : methodLabel,
    ...(savedList ? [] : benefits), accessLabel, savedList && !premiumLocked ? null : savedLabel]
    .filter(Boolean)
    .join('. ');

  const open = () => router.push(`/session/${session.id}`);

  // A row names the session, its length and its method. The benefits stay in the
  // accessible name and on the session page: six lines per entry made a wall of text.
  const meta = savedList ? duration : `${duration} · ${method}`;
  const marks = (
    <>
      {savedLabel && (!savedList || premiumLocked) ? (
        <Text variant="caption" testID={testID ? `${testID}.saved` : undefined}>{savedLabel}</Text>
      ) : null}
      {accessLabel ? (
        <Text variant="overline" testID={testID ? `${testID}.access` : undefined}>{accessLabel}</Text>
      ) : null}
    </>
  );

  if (variant === 'plate') {
    return (
      <AnimatedPressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
        onPress={open} onPressIn={handlePressIn} onPressOut={handlePressOut} style={style} className="items-center gap-1">
        <MeltedPainting source={artwork} testID={testID ? `${testID}.thumbnail` : undefined}
          style={styles.plate} />
        <Text variant="h1" className="text-center" testID={testID ? `${testID}.title` : undefined}>{title}</Text>
        <Text variant="bodySm" className="text-center" testID={testID ? `${testID}.method` : undefined}>{meta}</Text>
        {marks}
      </AnimatedPressable>
    );
  }

  return (
    <PaintedRow testID={testID} accessibilityLabel={accessibilityLabel} onPress={open}
      title={title} titleTestID={testID ? `${testID}.title` : undefined}
      meta={meta} metaTestID={testID ? `${testID}.method` : undefined}
      artwork={artwork} artworkTestID={testID ? `${testID}.thumbnail` : undefined}>
      {marks}
    </PaintedRow>
  );
}

const styles = StyleSheet.create({
  plate: { alignSelf: 'stretch', height: 210 },
});
