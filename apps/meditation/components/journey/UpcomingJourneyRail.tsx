import React from 'react';
import { View } from 'react-native';

import { PaintedRow, SectionMark } from '@/components/page';
import { Text } from '@/components/ui';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import type { ThemeMode } from '@/constants/theme';
import { useTranslation } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';
import type { Gate } from '@/lib/entitlements';
import { toMinutes } from '@/lib/library';
import type { MeditationSession, SessionId } from '@/lib/types';

type Props = {
  sessions: readonly MeditationSession[];
  appearance: ThemeMode;
  isSessionIncluded?: (sessionId: SessionId) => boolean;
  accessForSession?: (session: MeditationSession) => Gate;
  onOpen: (sessionId: SessionId) => void;
  testID?: string;
  subscriptionsEnabled?: boolean;
};

function UpcomingRow({ session, appearance, included, gate, onOpen, subscriptionsEnabled }: {
  session: MeditationSession;
  appearance: ThemeMode;
  included: boolean;
  gate?: Gate;
  onOpen: (sessionId: SessionId) => void;
  subscriptionsEnabled: boolean;
}) {
  const { t } = useTranslation();
  const testID = `home.journey.upcoming.${session.id}`;
  const title = t(`session.${session.id}.title` as TranslationKey);
  const meta = `${t('home.journey.minutes', { count: toMinutes(session.durationSec) })} · ${t(
    `category.${session.categorySlug}.name` as TranslationKey
  )}`;
  // Same rule as the ritual: without subscriptions there is no Plus to tell
  // apart, so the row carries no access word at all.
  const accessLabel = subscriptionsEnabled
    ? t(session.isPremium && !included ? 'common.plus' : 'common.free')
    : null;
  const quotaLabel = subscriptionsEnabled && gate?.allowed === false && gate.reason === 'monthly-quota'
    ? t('paywall.remaining.none')
    : null;

  return (
    <PaintedRow testID={testID} title={title} titleTestID={`${testID}.title`} meta={meta}
      artwork={getSessionArtwork(session.id, appearance)}
      artworkTestID={`home.journey.upcoming-artwork.${session.id}`}
      accessibilityLabel={`${title}. ${[meta, accessLabel, quotaLabel].filter(Boolean).join(' · ')}`}
      accessibilityHint={t('home.journey.openUpcoming')}
      onPress={() => onOpen(session.id)}>
      {accessLabel ? <Text variant="overline" testID={`${testID}.access`}>{accessLabel}</Text> : null}
      {quotaLabel ? <Text variant="overline">{quotaLabel}</Text> : null}
    </PaintedRow>
  );
}

/** The next practices, as rows of the page: nothing to scroll sideways, nothing cut. */
export function UpcomingJourneyRail({
  sessions,
  appearance,
  isSessionIncluded,
  accessForSession,
  onOpen,
  testID = 'home.journey.up-next',
  subscriptionsEnabled = true,
}: Props) {
  const { t } = useTranslation();
  const visibleSessions = sessions.slice(0, 3);
  if (visibleSessions.length === 0) return null;

  return (
    <View testID={testID}>
      <SectionMark label={t('home.journey.upNext')} />
      {visibleSessions.map((session) => (
        <UpcomingRow key={session.id} session={session} appearance={appearance}
          included={isSessionIncluded?.(session.id) ?? false} gate={accessForSession?.(session)}
          onOpen={onOpen} subscriptionsEnabled={subscriptionsEnabled} />
      ))}
    </View>
  );
}
