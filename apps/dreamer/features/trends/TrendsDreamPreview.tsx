import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Image as NativeImage, Platform, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { getDreamOriginalImageSource, getPictureCachePolicy } from '@/apps/dreamer/core/dream/images';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { DreamStar } from '@/apps/dreamer/core/ui/DreamStar';
import { DREAM_THEMES } from '@/apps/dreamer/core/dream/themes';
import type { DreamAnalysis, DreamTheme } from '@/apps/dreamer/core/types';
import { SEAL_EMBLEMS, SEAL_GOLD } from '@/apps/dreamer/features/journal/story/sealEmblems';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { PressableScale, Reveal } from '@/shared/ui/motion';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { StandardBottomSheet } from '@/shared/ui/StandardBottomSheet';

const SEAL_WINDOW = getNoctaliaPalette('dark').background;

// A provisional title often repeats the first line, sometimes cut in mid-word.
function repeatsStory(dream: DreamAnalysis) {
  const story = dream.transcript?.trim();
  const title = dream.title?.trim();
  if (!story || !title) return false;
  const start = title.replace(/(?:\.\.\.|…)$/u, '').trimEnd();
  return title === story || (start !== title && start.length > 0 && story.startsWith(start));
}

function DreamPreviewSeal({ theme }: { theme?: DreamTheme }) {
  return (
    <View testID="trends.preview.seal" className="h-[88px] w-[88px] items-center justify-center self-center rounded-full border border-champagne-soft"
      style={{ backgroundColor: SEAL_WINDOW }} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {theme ? (
        <NativeImage source={SEAL_EMBLEMS[theme]} tintColor={SEAL_GOLD} resizeMode="contain" style={{ width: 54, height: 54 }} />
      ) : <Reveal distance={-10}><DreamStar size={84} /></Reveal>}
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
    return <DreamPreviewSeal theme={dream.theme && DREAM_THEMES.includes(dream.theme) ? dream.theme : undefined} />;
  }

  return (
    <View testID="trends.preview.illustration"
      style={{ aspectRatio: 9 / 16 }}
      className={`overflow-hidden rounded-xl border border-line bg-ink-soft ${inline ? 'w-[36%] max-w-[148px]' : 'w-28 self-center'}`}>
      {uri ? <Image
        source={source}
        recyclingKey={uri}
        cachePolicy={getPictureCachePolicy(uri)}
        style={{ width: '100%', height: '100%' }}
        contentFit="contain"
        accessible
        accessibilityLabel={label}
        onError={() => {
          setUnavailable((previous) => [...previous, uri]);
          // A generated painting's two sources are one stored file: only the server has another.
          if (uri.startsWith('file:')) media.retry();
        }}
      /> : null}
    </View>
  );
}

export function TrendsDreamPreview({ dreams, onClose, onOpenDream, onOpenWeek, together = false }: {
  dreams: readonly DreamAnalysis[];
  together?: boolean;
  onClose: () => void;
  onOpenDream: (dream: DreamAnalysis) => void;
  onOpenWeek?: () => void;
}) {
  const { t } = useTranslation();
  const { formatDate, formatDreamDate } = useLocaleFormatting();
  const { width, fontScale } = useWindowDimensions();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [closing, setClosing] = useState<{ after?: () => void } | null>(null);
  const dream = dreams[selectedIndex] ?? dreams[0];
  if (!dream) return null;

  // Removing the selection also removes the sheet's background. Keep it and
  // the paused sky in place until SwiftUI finishes sliding the preview out.
  function dismiss(after?: () => void) {
    if (Platform.OS === 'ios') {
      setClosing(current => current ?? { after });
      return;
    }
    onClose();
    after?.();
  }
  const presentation = {
    visible: !closing,
    onClose: () => dismiss(),
    onDismissedIOS: Platform.OS === 'ios' ? () => {
      onClose();
      closing?.after?.();
    } : undefined,
  };

  const titleOf = (item: DreamAnalysis) => item.title?.trim() || t('trends.nights.untitled');
  const transcript = dream.transcript?.trim();
  const showTitle = !repeatsStory(dream);
  const inlineIllustration = width >= 375 && fontScale < 1.4;

  // Both original stories in one scroll. No media request or generated commentary
  // is needed to read the words together. Each date leads to its own journal page.
  if (together) return (
    <StandardBottomSheet {...presentation} title={t('trends.sky.pair.read')}
      closeButton={{ label: t('journal.detail.share_modal.close'), testID: 'trends.preview.close' }}
      testID="trends.preview.together">
      <View className="gap-5 pb-2">
        {dreams.map((item, index) => (
          <View key={getDreamIdentityKey(item)} className={index ? 'gap-2 border-t border-line pt-5' : 'gap-2'}>
            <Text className="font-sans text-caption text-champagne-on">{formatDreamDate(item.id)}</Text>
            {!repeatsStory(item) ? (
              <Text accessibilityRole="header" className="font-display-semibold text-h3 text-ivory">{titleOf(item)}</Text>
            ) : null}
            <Text testID={`trends.preview.story.${index}`} className="font-serif text-[18px] leading-7 text-ivory">
              {item.transcript}
            </Text>
            <PressableScale testID={`trends.preview.open.${index}`} accessibilityRole="button"
              accessibilityLabel={`${t('trends.preview.open')}, ${titleOf(item)}, ${formatDreamDate(item.id)}`}
              onPress={() => dismiss(() => onOpenDream(item))}
              className="min-h-[48px] self-start justify-center">
              <Text className="font-sans-medium text-body-sm text-champagne-on">{t('trends.preview.open')}</Text>
            </PressableScale>
          </View>
        ))}
      </View>
    </StandardBottomSheet>
  );

  return (
    <StandardBottomSheet
      {...presentation}
      title={t('trends.preview.title')}
      closeButton={{ label: t('journal.detail.share_modal.close'), testID: 'trends.preview.close' }}
      testID="trends.preview"
      actions={{
        primaryLabel: t('trends.preview.open'),
        primaryTrailingIcon: 'arrow.right',
        primaryTestID: 'trends.preview.open',
        onPrimary: () => dismiss(() => onOpenDream(dream)),
        linkLabel: onOpenWeek ? t('trends.preview.open_week') : undefined,
        linkTestID: 'trends.preview.openWeek',
        onLink: onOpenWeek ? () => dismiss(onOpenWeek) : undefined,
      }}
    >
      <View className="gap-4 pb-2">
        {dreams.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {dreams.map((item, index) => {
              const active = selectedIndex === index;
              const date = formatDate(item.id, { day: 'numeric', month: 'short' });
              return (
                <PressableScale key={getDreamIdentityKey(item)} onPress={() => setSelectedIndex(index)} accessibilityRole="button"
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
        <View className={`overflow-hidden gap-3 rounded-2xl border border-line bg-ink-card p-4 ${inlineIllustration ? 'flex-row items-center' : ''}`}>
          <JournalPaper />
          <DreamPreviewMedia key={dream.id} dream={dream} inline={inlineIllustration}
            label={t('analysis.reading.image_alt', { title: titleOf(dream) })} />
          <Reveal key={getDreamIdentityKey(dream)} delay={110} distance={7} className={`min-w-0 gap-1.5 ${inlineIllustration ? 'flex-1' : ''}`}>
            <Text className="font-sans text-caption text-ivory-muted">{formatDreamDate(dream.id)}</Text>
            {showTitle ? (
              <Text accessibilityRole="header" testID="trends.preview.dreamTitle" className="font-display-semibold text-h3 text-ivory">
                {titleOf(dream)}
              </Text>
            ) : null}
            {transcript ? (
              <Text numberOfLines={showTitle ? 4 : 6} testID="trends.preview.transcript" className="mt-1 font-serif text-[18px] leading-7 text-ivory">
                {transcript}
              </Text>
            ) : null}
          </Reveal>
        </View>
      </View>
    </StandardBottomSheet>
  );
}
