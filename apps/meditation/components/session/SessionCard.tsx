import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';

import { ArtworkGlassPanel, Text } from '@/components/ui';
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

import { SessionArtwork } from './SessionArtwork';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = {
  session: MeditationSession;
  /** `row` for lists, `feature` for the one hero card on a screen. */
  variant?: 'row' | 'feature';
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
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 280;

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
  const panelAppearance = savedList ? undefined : appearance;
  const artwork = getSessionArtwork(session.id, appearance);
  const accessibilityLabel = [title, durationMeta, savedList ? null : methodLabel,
    ...(savedList ? [] : benefits), accessLabel, savedList && !premiumLocked ? null : savedLabel]
    .filter(Boolean)
    .join('. ');

  const open = () => router.push(`/session/${session.id}`);

  const accessBadge = accessLabel ? (
    <Text variant="overline" testID={testID ? `${testID}.access` : undefined}>
      {accessLabel}
    </Text>
  ) : null;

  const practiceLine = (
    <View className="mt-1 gap-0.5" testID={testID ? `${testID}.practice` : undefined}>
      <Text
        variant="caption"
        tone="muted"
        testID={testID ? `${testID}.method` : undefined}>
        {method}
      </Text>
    </View>
  );

  const benefitList = (
    <View className="mt-1 gap-0.5" testID={testID ? `${testID}.benefits` : undefined}>
      {benefits.map((benefit, index) => (
        <Text
          key={`${session.id}.benefit.${index + 1}`}
          variant="caption"
          testID={testID ? `${testID}.benefit.${index + 1}` : undefined}>
          {benefit}
        </Text>
      ))}
    </View>
  );

  if (variant === 'feature') {
    return (
      <AnimatedPressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={open}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={style}>
        <SessionArtwork
          accent={session.accent}
          source={artwork}
          rounded="artwork"
          className="min-h-48 justify-end">
          <View className="gap-1 p-gutter">
            <View className="flex-row flex-wrap items-center gap-2">
              {accessBadge}
              {savedLabel ? (
                <Text variant="caption" tone="muted" testID={testID ? `${testID}.saved` : undefined}>
                  {savedLabel}
                </Text>
              ) : null}
            </View>
            <Text variant="h1" testID={testID ? `${testID}.title` : undefined}>
              {title}
            </Text>
            <Text variant="bodySm">{durationMeta}</Text>
            {practiceLine}
            {benefitList}
          </View>
        </SessionArtwork>
      </AnimatedPressable>
    );
  }

  const rowContent = (
    <>
      <SessionArtwork
        accent={session.accent}
        source={artwork}
        appearance={appearance}
        rounded="md"
        className={stacked ? 'h-24 w-full' : savedList ? 'h-12 w-12' : 'h-20 w-20'}
        testID={testID ? `${testID}.thumbnail` : undefined}
      />
      <View className={stacked ? 'min-w-0' : 'min-w-0 flex-1'}>
        {/* A list row names the session, its length and its method. The three
            benefits stay in the accessible name and on the session page: six
            lines per card made the catalogue a wall of text. */}
        <Text variant={savedList ? 'h3' : 'h2'} testID={testID ? `${testID}.title` : undefined}>
          {title}
        </Text>
        <Text variant="bodySm" tone={appearance ? 'default' : undefined} className="mt-1">
          {durationMeta}
        </Text>
        {savedList ? null : practiceLine}
        {savedLabel && (!savedList || premiumLocked) ? (
          <Text variant="caption" className="mt-1" testID={testID ? `${testID}.saved` : undefined}>
            {savedLabel}
          </Text>
        ) : null}
        {accessBadge}
      </View>
    </>
  );

  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={open}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={style}
      className={
        panelAppearance
          ? 'rounded-xl'
          : `gap-3 rounded-xl border border-hairline bg-ink-card p-3 ${stacked ? '' : 'flex-row items-start'}`
      }>
      {panelAppearance ? (
        <ArtworkGlassPanel
          appearance={panelAppearance}
          contentStyle={stacked ? styles.stacked : styles.glassRow}
          testID={testID ? `${testID}.glass` : undefined}>
          {rowContent}
        </ArtworkGlassPanel>
      ) : (
        rowContent
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  glassRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
  stacked: {
    gap: 12,
    padding: 12,
  },
});
