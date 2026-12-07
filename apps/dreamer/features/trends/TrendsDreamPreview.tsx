import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Image as NativeImage, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { getDreamOriginalImageSource } from '@/apps/dreamer/core/dream/images';
import { DREAM_THEMES } from '@/apps/dreamer/core/dream/themes';
import type { DreamAnalysis, DreamTheme } from '@/apps/dreamer/core/types';
import { SEAL_EMBLEMS, SEAL_GOLD } from '@/apps/dreamer/features/journal/story/sealEmblems';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { PressableScale } from '@/shared/ui/motion';
import { StandardBottomSheet } from '@/shared/ui/StandardBottomSheet';

const SEAL_WINDOW = getNoctaliaPalette('dark').background;

function DreamPreviewSeal({ theme }: { theme: DreamTheme }) {
  return (
    <View testID="trends.preview.seal" className="h-[88px] w-[88px] items-center justify-center self-center rounded-full border border-champagne-soft"
      style={{ backgroundColor: SEAL_WINDOW }} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <NativeImage source={SEAL_EMBLEMS[theme]} tintColor={SEAL_GOLD} resizeMode="contain" style={{ width: 54, height: 54 }} />
    </View>
  );
}

function DreamPreviewMedia({ dream, label, inline }: { dream: DreamAnalysis; label: string; inline: boolean }) {
  const media = useDreamMedia(dream);
  const [unavailable, setUnavailable] = useState<readonly string[]>([]);
  const original = getDreamOriginalImageSource(dream, media);
  const source = [
    original,
    { uri: media.thumbnailUrl, cacheKey: media.thumbnailCacheKey },
  ].find((candidate) => candidate?.uri && !unavailable.includes(candidate.uri));
  const uri = source?.uri;
  if (!uri && !media.loading) {
    return dream.theme && DREAM_THEMES.includes(dream.theme) ? <DreamPreviewSeal theme={dream.theme} /> : null;
  }

  return (
    <View testID="trends.preview.illustration"
      style={{ aspectRatio: 9 / 16 }}
      className={`overflow-hidden rounded-xl border border-line bg-ink-soft ${inline ? 'w-[36%] max-w-[148px]' : 'w-28 self-center'}`}>
      {uri ? <Image
        source={source}
        recyclingKey={uri}
        cachePolicy="memory-disk"
        style={{ width: '100%', height: '100%' }}
        contentFit="contain"
        accessible
        accessibilityLabel={label}
        onError={() => setUnavailable((previous) => [...previous, uri])}
      /> : null}
    </View>
  );
}

export function TrendsDreamPreview({ dreams, onClose, onOpenDream, onOpenWeek }: {
  dreams: readonly DreamAnalysis[];
  onClose: () => void;
  onOpenDream: (dream: DreamAnalysis) => void;
  onOpenWeek?: () => void;
}) {
  const { t } = useTranslation();
  const { formatDate, formatDreamDate } = useLocaleFormatting();
  const { width, fontScale } = useWindowDimensions();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const dream = dreams[selectedIndex] ?? dreams[0];
  if (!dream) return null;

  const titleOf = (item: DreamAnalysis) => item.title?.trim() || t('trends.nights.untitled');
  const transcript = dream.transcript?.trim();
  const inlineIllustration = width >= 375 && fontScale < 1.4;

  return (
    <StandardBottomSheet
      visible
      onClose={onClose}
      title={t('trends.preview.title')}
      closeButton={{ label: t('journal.detail.share_modal.close'), testID: 'trends.preview.close' }}
      testID="trends.preview"
      actions={{
        primaryLabel: t('trends.preview.open'),
        primaryTrailingIcon: 'arrow.right',
        primaryTestID: 'trends.preview.open',
        onPrimary: () => {
          onClose();
          onOpenDream(dream);
        },
        linkLabel: onOpenWeek ? t('trends.preview.open_week') : undefined,
        linkTestID: 'trends.preview.openWeek',
        onLink: onOpenWeek ? () => {
          onClose();
          onOpenWeek();
        } : undefined,
      }}
    >
      <View className="gap-4 pb-2">
        {dreams.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {dreams.map((item, index) => {
              const active = selectedIndex === index;
              const date = formatDate(item.id, { day: 'numeric', month: 'short' });
              return (
                <PressableScale key={item.id} onPress={() => setSelectedIndex(index)} accessibilityRole="button"
                  accessibilityState={{ selected: active }} accessibilityLabel={`${titleOf(item)}, ${date}`}
                  testID={`trends.preview.dream.${index}`}
                  className={`min-h-[44px] max-w-[174px] justify-center rounded-xl border px-3 py-2 ${active ? 'border-champagne-soft bg-champagne-dim' : 'border-line bg-ink-card'}`}>
                  <Text numberOfLines={1} className="font-sans-semibold text-caption text-ivory">{titleOf(item)}</Text>
                  <Text className="text-caption text-ivory-muted">{date}</Text>
                </PressableScale>
              );
            })}
          </ScrollView>
        ) : null}
        <View className={`gap-3 rounded-2xl border border-line bg-ink-card p-4 ${inlineIllustration ? 'flex-row items-center' : ''}`}>
          <DreamPreviewMedia key={dream.id} dream={dream} inline={inlineIllustration}
            label={t('analysis.reading.image_alt', { title: titleOf(dream) })} />
          <View className={`min-w-0 gap-1.5 ${inlineIllustration ? 'flex-1' : ''}`}>
            <Text className="font-sans text-caption text-ivory-muted">{formatDreamDate(dream.id)}</Text>
            <Text accessibilityRole="header" testID="trends.preview.dreamTitle" className="font-display-semibold text-h3 text-ivory">
              {titleOf(dream)}
            </Text>
            {transcript ? (
              <Text numberOfLines={4} testID="trends.preview.transcript" className="mt-1 font-sans text-body leading-6 text-ivory">
                {transcript}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    </StandardBottomSheet>
  );
}
