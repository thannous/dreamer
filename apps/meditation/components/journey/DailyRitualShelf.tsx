import React from 'react';
import { View } from 'react-native';

import { ACTIVE_JOURNEY_CTA_TEST_ID } from '@/components/journey/WorldJourneyPicker';
import { PracticeCue } from '@/components/session/PracticeCue';
import { Button, Text } from '@/components/ui';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import { formatTime } from '@/lib/audio';
import { useTranslation } from '@/context/LanguageContext';
import { formatQuotaResetDate, type Gate, type GateReason } from '@/lib/entitlements';
import type { MeditationSession, SessionId, SessionProgress } from '@/lib/types';
import type { TranslationKey } from '@/lib/i18n';
import { toMinutes } from '@/lib/library';
import { RESUME_MAX_RATIO, RESUME_MIN_RATIO } from '@/lib/types';

type Props = {
  session: MeditationSession;
  sessionProgress?: SessionProgress;
  /** The page is titled by its place: the practice then has to be named here. */
  named?: boolean;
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
};

function remainingQuotaCopy(
  remainingPlays: number,
  t: (key: TranslationKey, values?: Record<string, string | number>) => string
): string {
  if (remainingPlays === 0) return t('paywall.remaining.none');
  if (remainingPlays === 1) return t('paywall.remaining.one');
  return t('paywall.remaining', { count: remainingPlays });
}

/** « 10 min · Sleep », above the title and in the action's accessible name. */
export function ritualMeta(
  session: MeditationSession,
  t: (key: TranslationKey, values?: Record<string, string | number>) => string
): string {
  return `${t('home.journey.minutes', { count: toMinutes(session.durationSec) })} · ${t(
    `category.${session.categorySlug}.name` as TranslationKey
  )}`;
}

/** The page already shows and names the practice; this is its cue and its action. */
export function DailyRitualShelf({
  session,
  sessionProgress,
  named = false,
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
}: Props) {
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
  const meta = ritualMeta(session, t);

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
      <View className="items-center gap-2">
        {named ? (
          <>
            <Text variant="h3" className="text-center" testID="home.journey.ritual-title">{title}</Text>
            <Text variant="bodySm" className="text-center" testID="home.journey.ritual-overline">{meta}</Text>
          </>
        ) : null}
        <PracticeCue session={session} testID="home.journey.cue" />
        {canResume && sessionProgress ? (
          <Text variant="bodySm" className="text-center">
            {t('mini.remaining', { time: formatTime(session.durationSec - sessionProgress.positionSec) })}
          </Text>
        ) : null}
        {showsPlus || blockedReason ? (
          <Text variant="overline" className="text-center" testID="home.journey.ritual-access">
            {accessLabel}
          </Text>
        ) : null}
        {quotaCopy ? (
          <View className="gap-1" testID="home.journey.quota">
            <Text variant="caption" tone="muted" className="text-center">
              {quotaCopy}
            </Text>
            <Text variant="caption" tone="muted" className="text-center" testID="home.journey.quota-reset">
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
        className={compact ? 'mt-3' : 'mt-4'}
        arrow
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
        <Button testID="home.journey.details" className="mt-1" variant="ghost" size="md" labelVariant="label"
          label={t('journey.details')} onPress={onDetails} />
      ) : null}
    </View>
  );
}
