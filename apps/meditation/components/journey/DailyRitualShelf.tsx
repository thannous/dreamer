import React from 'react';
import { Pressable, View } from 'react-native';

import { ACTIVE_JOURNEY_CTA_TEST_ID } from '@/components/journey/WorldJourneyPicker';
import { WorldPathProgress } from '@/components/journey/WorldPathProgress';
import { isGuidedSession } from '@/content/narration';
import { PracticeCue, PracticePortal, usePortalSize } from '@/components/session/PracticePortal';
import { IconSymbol, Button, Text } from '@/components/ui';
import { Themes } from '@/constants/theme';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import { formatTime } from '@/lib/audio';
import { useTranslation } from '@/context/LanguageContext';
import type { MeditationWorld } from '@/constants/worlds';
import { formatQuotaResetDate, type Gate, type GateReason } from '@/lib/entitlements';
import type { MeditationSession, SessionId, SessionProgress } from '@/lib/types';
import type { TranslationKey } from '@/lib/i18n';
import { toMinutes } from '@/lib/library';
import { RESUME_MAX_RATIO, RESUME_MIN_RATIO } from '@/lib/types';

type Props = {
  session: MeditationSession;
  sessionProgress?: SessionProgress;
  journeyProgress: Record<SessionId, SessionProgress>;
  world: MeditationWorld;
  onDetails?: () => void;
  isSessionIncluded?: (sessionId: SessionId) => boolean;
  accessGate: Gate;
  remainingPlays: number;
  quotaResetDay: string;
  isPlus: boolean;
  subscriptionsEnabled?: boolean;
  onOpen: () => void;
  onOpenPaywall: (reason: GateReason) => void;
  onOpenAlternative?: () => void;
  onOpenJourney?: () => void;
};

function remainingQuotaCopy(
  remainingPlays: number,
  t: (key: TranslationKey, values?: Record<string, string | number>) => string
): string {
  if (remainingPlays === 0) return t('paywall.remaining.none');
  if (remainingPlays === 1) return t('paywall.remaining.one');
  return t('paywall.remaining', { count: remainingPlays });
}

/** The image tells the listener what they are about to practise. */
export function DailyRitualShelf({
  session,
  sessionProgress,
  journeyProgress,
  world,
  onDetails,
  isSessionIncluded,
  accessGate,
  remainingPlays,
  quotaResetDay,
  isPlus,
  subscriptionsEnabled = true,
  onOpen,
  onOpenPaywall,
  onOpenAlternative,
  onOpenJourney,
}: Props) {
  const size = usePortalSize();
  const compact = useCompactLayout();
  const { t, language } = useTranslation();
  const ratio = sessionProgress ? sessionProgress.positionSec / session.durationSec : 0;
  const canResume = ratio >= RESUME_MIN_RATIO && ratio <= RESUME_MAX_RATIO;
  const progressPercent = Math.round(Math.min(Math.max(ratio, 0), 1) * 100);
  const title = t(`session.${session.id}.title` as TranslationKey);
  const included = isSessionIncluded?.(session.id) ?? false;
  const gate: Gate =
    included || !subscriptionsEnabled ? { allowed: true } : accessGate;
  const blockedReason = gate.allowed ? null : gate.reason;
  const showsPlus = subscriptionsEnabled && session.isPremium && !included;
  const accessLabel = showsPlus
    ? t('common.plus')
    : blockedReason === 'monthly-quota'
      ? t('home.journey.quotaUsed')
      : t('common.free');
  const quotaRelevant =
    subscriptionsEnabled &&
    !isPlus &&
    !included &&
    !showsPlus &&
    Number.isFinite(remainingPlays);
  const quotaCopy = quotaRelevant ? remainingQuotaCopy(remainingPlays, t) : null;
  const meta = `${t('home.journey.minutes', { count: toMinutes(session.durationSec) })} · ${t(
    `category.${session.categorySlug}.name` as TranslationKey
  )}`;

  const resetLabel = t('paywall.reset', {
    date: formatQuotaResetDate(quotaResetDay, language),
  });
  const ctaKey: TranslationKey =
    blockedReason === 'premium-session' || blockedReason === 'monthly-quota'
      ? 'paywall.options'
      : canResume
        ? 'session.resume'
        : 'session.play';
  return (
    <View testID="home.journey.ritual" className="w-full max-w-md self-center">
      <PracticePortal appearance={world.appearance} size={size} session={session}
        testID="home.journey.ritual-artwork" />
      <View className={compact ? 'items-center gap-1 pt-2' : 'items-center gap-2 pt-4'}>
        <Text variant={compact ? 'label' : 'overline'} tone="accent" className="text-center"
          testID="home.journey.ritual-overline">
          {meta}
        </Text>
        <Text variant={compact ? 'chapter' : 'display'} accessibilityRole="header"
          className="text-center" testID="home.journey.ritual-title">
          {title}
        </Text>
        <PracticeCue session={session} testID="home.journey.cue" />
        <Text variant="bodySm" className="text-center">
          {canResume && sessionProgress
            ? t('mini.remaining', { time: formatTime(session.durationSec - sessionProgress.positionSec) })
            : t(isGuidedSession(session.id) ? 'studio.guided' : 'session.format')}
        </Text>
        {showsPlus || blockedReason ? (
          <Text variant="overline" testID="home.journey.ritual-access">
            {accessLabel}
          </Text>
        ) : null}
        {quotaCopy ? (
          <View className="gap-1" testID="home.journey.quota">
            <Text variant="caption" tone="muted">
              {quotaCopy}
            </Text>
            <Text variant="caption" tone="muted" testID="home.journey.quota-reset">
              {resetLabel}
            </Text>
          </View>
        ) : null}
      </View>

      {canResume ? (
        <View
          className="mt-4 gap-2"
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={title}
          accessibilityValue={{ min: 0, max: 100, now: progressPercent }}>
          <View className="h-1 overflow-hidden rounded-full bg-ink-panel">
            <View
              className="h-full rounded-full bg-champagne"
              style={{ width: `${progressPercent}%` }}
            />
          </View>
        </View>
      ) : null}

      <Button
        testID={ACTIVE_JOURNEY_CTA_TEST_ID}
        className={compact ? 'mt-3' : 'mt-5'}
        luminous
        size={compact ? 'md' : 'lg'}
        label={t(ctaKey)}
        accessibilityLabel={[t(ctaKey), title, meta, subscriptionsEnabled ? accessLabel : null].filter(Boolean).join('. ')}
        onPress={() => {
          if (blockedReason) {
            onOpenPaywall(blockedReason);
            return;
          }
          onOpen();
        }}
      />
      {blockedReason && onOpenAlternative ? (
        <Button
          className="mt-2"
          variant="secondary"
          testID="home.journey.quota-alternative"
          label={t('home.breathe.title')}
          accessibilityLabel={t('home.breathe.subtitle')}
          onPress={onOpenAlternative}
        />
      ) : null}
      {onDetails ? (
        <Pressable testID="home.journey.details" accessibilityRole="button"
          onPress={onDetails} className="min-h-12 flex-row items-center justify-center gap-1 active:opacity-70">
          <Text variant="label">{t('journey.details')}</Text>
          <IconSymbol name="chevron.right" size={15} color={Themes[world.appearance].accentText} />
        </Pressable>
      ) : null}
      <WorldPathProgress world={world} progress={journeyProgress} sessionId={session.id}
        onPress={onOpenJourney} className="border-t border-hairline" />
    </View>
  );
}
