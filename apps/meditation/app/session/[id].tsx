import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { isGuidedSession } from '@/content/narration';
import { PracticeCue, PracticePortal, usePortalSize } from '@/components/session/PracticePortal';
import { WorldScene } from '@/components/worlds/WorldScene';
import { BackLink, Button, Card, IconSymbol, Text } from '@/components/ui';
import { Themes } from '@/constants/theme';
import { resolveAccessibleWorld } from '@/constants/worlds';
import { getSessionPractice } from '@/content/sessionPractice';
import { isFreeTimer, isStory, SESSION_BY_ID } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { TID } from '@/lib/testIDs';
import { useLibrary } from '@/context/LibraryContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { useWorld } from '@/context/WorldContext';
import { useWorldPurchases } from '@/context/WorldPurchaseContext';
import type { TranslationKey } from '@/lib/i18n';
import { formatQuotaResetDate } from '@/lib/entitlements';
import { toMinutes } from '@/lib/library';
import { RESUME_MAX_RATIO, RESUME_MIN_RATIO } from '@/lib/types';
import { isSessionIncludedInOwnedWorld } from '@/lib/worldJourneys';

export default function SessionDetail() {
  const { id, worldId: worldParam } = useLocalSearchParams<{
    id: string;
    worldId?: string;
  }>();
  const router = useRouter();
  const portalSize = usePortalSize();
  const { t, language } = useTranslation();
  const { isFavorite, toggleFavorite, progress } = useLibrary();
  const {
    gateForSession,
    openPaywall,
    remainingPlays,
    quotaResetDay,
    isPlus,
    subscriptionsEnabled = true,
  } = useSubscription();
  const { world: selectedWorld } = useWorld();
  const { loaded: worldPurchasesLoaded, isWorldOwned } = useWorldPurchases();
  const world = resolveAccessibleWorld([worldParam, selectedWorld.id], isWorldOwned);
  const worldColors = Themes[world.appearance];

  const session = id ? SESSION_BY_ID[id] : undefined;

  // A stale deep link to a session that no longer exists must not crash.
  if (!session) {
    return (
      <WorldScene world={world} artwork="trainer" scrimStrength={1.2}>
        <View className="flex-1 items-center justify-center px-gutter">
          <Card className="w-full max-w-md gap-4">
            <Text variant="h3">{t('notFound.title')}</Text>
            <Button label={t('complete.home')} onPress={() => router.replace('/')} />
          </Card>
        </View>
      </WorldScene>
    );
  }

  const { method, setupBenefit } = getSessionPractice(session.id);
  const entry = progress[session.id];
  const ratio = entry ? entry.positionSec / session.durationSec : 0;
  const canResume = ratio >= RESUME_MIN_RATIO && ratio <= RESUME_MAX_RATIO;
  const saved = isFavorite(session.id);

  const included = isSessionIncludedInOwnedWorld(world.id, session.id, isWorldOwned);
  const gate =
    included || !subscriptionsEnabled
      ? { allowed: true as const }
      : gateForSession(session);
  const awaitingWorldPurchases = !worldPurchasesLoaded;
  const remainingCopy =
    remainingPlays === 0
      ? t('paywall.remaining.none')
      : remainingPlays === 1
        ? t('paywall.remaining.one')
        : t('paywall.remaining', { count: remainingPlays });
  const resetLabel = t('paywall.reset', {
    date: formatQuotaResetDate(quotaResetDay, language),
  });
  // Quota/Plus copy only when they still decide access. An owned-world
  // inclusion already grants play, so those cues would be dishonest.
  const showsQuota =
    subscriptionsEnabled && !included && !isPlus && !session.isPremium;
  const ctaLabel = !gate.allowed
    ? t('paywall.options')
    : canResume
      ? t('session.resume')
      : (entry?.completedCount ?? 0) > 0
        ? t('session.replay')
        : t('session.play');
  // No access word while subscriptions are off: every session is open, so
  // « Free » above the title would head the page with its least useful fact.
  const accessLabel = !subscriptionsEnabled
    ? null
    : included || !session.isPremium
      ? t('common.free')
      : t('common.plus');

  return (
    <WorldScene world={world} artwork="trainer" quietGround edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-gutter pt-2">
        <BackLink testID={TID.Button.SessionBack} label={t('common.back')}
          iconColor={worldColors.accentText} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? t('session.favorite.remove') : t('session.favorite.add')}
          accessibilityState={{ selected: saved }}
          testID={TID.Button.SessionFavorite}
          onPress={() => toggleFavorite(session.id)}
          style={{ minHeight: 48 }}
          className="h-12 w-12 items-center justify-center rounded-full border border-hairline bg-ink-card active:opacity-70">
          <IconSymbol
            name={saved ? 'bookmark.fill' : 'bookmark'}
            color={worldColors.accentText}
            size={21}
          />
        </Pressable>
      </View>
      <ScrollView testID={TID.Screen.SessionDetail}
        contentContainerClassName="grow items-center justify-center px-gutter py-4"
        showsVerticalScrollIndicator={false}>
        <View className="w-full max-w-md items-center gap-3">
          <PracticePortal appearance={world.appearance} size={portalSize} session={session}
            testID="session.artwork" />
          {accessLabel ? (
            <Text variant="overline" testID="session.access">
              {accessLabel}
            </Text>
          ) : null}
          {showsQuota ? (
            <View className="gap-1" testID="session.quota">
              <Text variant="caption" tone="muted">
                {remainingCopy}
              </Text>
              <Text variant="caption" tone="muted" testID="session.quota-reset">
                {resetLabel}
              </Text>
            </View>
          ) : null}
          {/* A free meditation's title already gives its name and its length. */}
          {isFreeTimer(session.id) ? null : (
            <Text variant="overline" testID="session.method" className="text-center">
              {isStory(session.id) ? t('studio.stories') : t(`session.method.${method}`)} · {t('common.minutes', { count: toMinutes(session.durationSec) })}
            </Text>
          )}
          <Text variant="h1" accessibilityRole="header" className="text-center">
            {t(`session.${session.id}.title` as TranslationKey)}
          </Text>
          <PracticeCue session={session} testID="session.cue" />
          <Text variant="bodySm" testID="session.format" className="text-center">{t(isGuidedSession(session.id) ? 'studio.guided' : 'session.format')}</Text>
          {setupBenefit ? (
            <Text variant="bodySm" className="text-center" testID="session.setup">
              {t(`session.${session.id}.benefit.${setupBenefit}` as TranslationKey)}
            </Text>
          ) : null}
        </View>
      </ScrollView>

      <View className="w-full max-w-md gap-3 self-center px-gutter pb-3 pt-3">
        {!awaitingWorldPurchases && !gate.allowed && gate.reason === 'monthly-quota' ? (
          <Button
            variant="secondary"
            testID="session.quota-alternative"
            label={t('home.breathe.title')}
            onPress={() => router.push('/breathe')}
          />
        ) : null}
        <Button
          testID={TID.Button.SessionPlay}
          label={ctaLabel}
          luminous
          loading={awaitingWorldPurchases}
          disabled={awaitingWorldPurchases}
          onPress={() => {
            // World purchases must hydrate before a deep-linked owned world
            // is treated as unowned and sent to the paywall.
            if (awaitingWorldPurchases) return;
            // The gate is checked here rather than inside the player: a listener
            // should meet the paywall before the artwork, not after it.
            if (subscriptionsEnabled && !gate.allowed) {
              openPaywall(gate.reason);
              return;
            }
            router.push(`/player/${session.id}?worldId=${world.id}&intent=resume`);
          }}
        />
      </View>
    </WorldScene>
  );
}
