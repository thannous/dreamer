import React from 'react';
import { View, useWindowDimensions } from 'react-native';

import { SessionArtwork } from '@/components/session/SessionArtwork';
import { ArtworkGlassPanel, Button, Text } from '@/components/ui';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import type { ThemeMode } from '@/constants/theme';
import { useTranslation } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';
import { toMinutes } from '@/lib/library';
import type { DailyReturnOffer } from '@/lib/streak';

type Props = {
  offer: DailyReturnOffer;
  locked: boolean;
  compact?: boolean;
  appearance: ThemeMode;
  onPress: () => void;
};

export function DailyReturnCard({
  offer,
  locked,
  compact = false,
  appearance,
  onPress,
}: Props) {
  const { t } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 300;
  const { session } = offer;
  const title = t(`session.${session.id}.title` as TranslationKey);
  const cta = locked || offer.kind === 'recent' ? t('journey.details') : t('profile.listen');

  return (
    <ArtworkGlassPanel
      appearance={appearance}
      contentStyle={{ gap: 16, padding: compact ? 14 : 18 }}
      testID="profile.return-glass">
      <View className={stacked ? 'gap-3' : 'flex-row items-center gap-4'}>
        <SessionArtwork
          testID="profile.return.artwork"
          source={getSessionArtwork(session.id, appearance)}
          accent={session.accent}
          className={stacked ? 'h-28 w-full' : 'h-20 w-20'}
        />
        <View className={stacked ? 'gap-1' : 'flex-1 gap-1'}>
          <Text variant="overline">{t(offer.kind === 'saved' ? 'profile.lastSaved' : 'profile.lastPractice')}</Text>
          <Text variant={compact || stacked ? 'h3' : 'h2'} testID="profile.return.title">{title}</Text>
          <Text variant="bodySm" testID="profile.return.subtitle">
            {t('common.minutes', { count: toMinutes(session.durationSec) })}
          </Text>
        </View>
      </View>
      {locked ? (
        <Text variant="caption" testID="profile.return.locked">{t('session.saved.locked')}</Text>
      ) : null}
      <Button
        testID="profile.return.cta"
        label={cta}
        size="md"
        labelVariant="body"
        onPress={onPress}
      />
    </ArtworkGlassPanel>
  );
}
