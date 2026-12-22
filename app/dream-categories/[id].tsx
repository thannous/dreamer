import { Image } from 'expo-image';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnalysisReadingModal } from '@/apps/dreamer/features/analysis/AnalysisReadingModal';
import { Exploration360Panel } from '@/apps/dreamer/features/chat/ui/Exploration360Panel';
import { DreamerArtworkWindow } from '@/shared/ui/DreamerBackground';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { ScrollPerfProvider } from '@/apps/dreamer/core/ui/ScrollPerfContext';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useClearWebFocus } from '@/apps/dreamer/core/hooks/useClearWebFocus';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { useQuota } from '@/apps/dreamer/features/quota/useQuota';
import { useScrollIdle } from '@/apps/dreamer/core/ui/useScrollIdle';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamRouteParams, resolveDreamRoute } from '@/apps/dreamer/core/dream/route';
import { isDreamExplored } from '@/apps/dreamer/features/journal/usage';
import { canUseExploration360Synthesis, getExploration360SynthesisStatus } from '@/apps/dreamer/features/chat/exploration360';
import { getDreamImageVersion, getPictureCachePolicy, withCacheBuster } from '@/apps/dreamer/core/dream/images';
import { buildPaywallHref } from '@/apps/dreamer/features/paywall/route';
import { TID } from '@/shared/platform/testIDs';
import { HeaderScrollView, useHeaderScroll } from '@/shared/ui/headerStretch';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';
import { TypeScale } from '@/shared/design/typeScale';

const CATEGORY_ICONS = { symbols: 'sparkles', emotions: 'heart.fill', growth: 'leaf.fill' } as const;

function DreamCategoriesScreen() {
  // This screen's own scroll, published to its header painting and title.
  const onHeaderScroll = useHeaderScroll();
  const { t } = useTranslation();
  const route = useLocalSearchParams<{ id: string; remoteId?: string; clientRequestId?: string }>();
  const { dreams } = useDreamsData();
  const { colors, mode } = useTheme();
  const { fontScale } = useWindowDimensions();
  const tokens = getNoctaliaDesignTokens(colors, mode);
  const insets = useSafeAreaInsets();
  const { width: contentWidth } = useContentWindow();
  const artworkBleed = CONTENT_GUTTER + Math.max(0, (contentWidth - CONTENT_MAX_WIDTH) / 2);
  const scrollPerf = useScrollIdle();
  const [reading, setReading] = useState(false);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  useClearWebFocus();
  const dream = resolveDreamRoute(dreams, route);
  const { tier, subscriptionLoading } = useQuota({ dreamId: dream?.id, dream });
  const media = useDreamMedia(dream);
  const status = getExploration360SynthesisStatus(dream);
  const mediaUrl = media.thumbnailUrl || media.imageUrl;
  const cacheKey = media.thumbnailUrl ? media.thumbnailCacheKey : media.imageCacheKey;
  const uri = mediaUrl ? withCacheBuster(mediaUrl, getDreamImageVersion(dream ?? {})) : '';
  const imageIdentity = JSON.stringify([media.accessScope, cacheKey, uri]);
  const source = useMemo(() => uri ? { uri, cacheKey } : undefined, [uri, cacheKey]);
  const showImage = Boolean(source && !media.error && imageIdentity !== failedImage);
  const canUseSynthesis = canUseExploration360Synthesis(tier);
  const subscriptionReady = !subscriptionLoading || canUseSynthesis;

  if (!dream) {
    return <View style={[styles.empty, { backgroundColor: tokens.screen.background }]}>
      <Text style={[styles.description, { color: tokens.text.primary }]}>{t('dream_categories.not_found.title')}</Text>
    </View>;
  }

  const openChat = () => router.push({ pathname: '/dream-chat/[id]', params: getDreamRouteParams(dream) });
  const openSynthesis = () => {
    if (!subscriptionReady) return;
    router.push(canUseSynthesis
      ? { pathname: '/dream-chat/[id]', params: { ...getDreamRouteParams(dream), mode: 'synthesis' } }
      : buildPaywallHref('exploration_limit'));
  };

  return (
    <ScrollPerfProvider activity={scrollPerf.activity}>
      <View style={[styles.screen, { backgroundColor: tokens.screen.background }]} testID="screen.dreamCategories">
        <HeaderScrollView onScroll={onHeaderScroll} scrollEventThrottle={16} contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }]}
          onScrollBeginDrag={scrollPerf.onScrollBeginDrag} onScrollEndDrag={scrollPerf.onScrollEndDrag}
          onMomentumScrollBegin={scrollPerf.onMomentumScrollBegin} onMomentumScrollEnd={scrollPerf.onMomentumScrollEnd}>
          {/* Full width even where the reading column is capped (an open Duo, a tablet). */}
          <DreamerArtworkWindow scene="dialogue" style={{ marginHorizontal: -artworkBleed }} bleedTop={insets.top + 8} />
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t('navigation.back')}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <IconSymbol name="chevron.left" size={22} color={tokens.accent.text} />
            <Text style={[styles.backText, { color: tokens.accent.text }]}>{t('journal.detail.zone.dream')}</Text>
          </Pressable>

          <Text accessibilityRole="header" style={[styles.title, { color: tokens.text.primary }]}>{t('dream_categories.exploration360.eyebrow')}</Text>
          <View style={[styles.dreamContext, fontScale >= 1.5 && styles.largeTypeContext]}>
            {showImage ? <Image testID="image.reflection.dream" source={source} contentFit="cover" contentPosition="center"
              cachePolicy={getPictureCachePolicy(uri)} recyclingKey={imageIdentity} transition={0}
              accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
              onError={() => setFailedImage(imageIdentity)} style={styles.thumbnail} /> : null}
            <View style={styles.dreamCopy}>
              <Text accessibilityRole="header" style={[styles.dreamTitle, { color: tokens.text.primary }]}>{dream.title}</Text>
              {dream.interpretation?.trim() ? <Pressable onPress={() => setReading(true)} testID="btn.dreamCategory.readAnalysis"
                accessibilityRole="button" style={({ pressed }) => [styles.readAnalysis, pressed && styles.pressed]}>
                <IconSymbol name="book" size={18} color={tokens.accent.text} />
                <Text style={[styles.linkText, { color: tokens.accent.text }]}>{t('dream_categories.read_analysis')}</Text>
              </Pressable> : null}
            </View>
          </View>
          {status.progress.completedCount > 0 ? <View style={styles.exchangeSaved}>
            <IconSymbol name="checkmark.circle.fill" size={22} color={tokens.status.success.icon} />
            <Text testID="text.reflection.exchangeSaved" accessibilityLiveRegion="polite"
              style={[styles.description, { color: tokens.text.secondary }]}>{t('dream_categories.exchange_saved')}</Text>
          </View> : null}

          {/* Keep the recap with the exchange it follows, before any new questions wrap. */}
          <Exploration360Panel hasSynthesis={status.hasSynthesis} canGenerateSynthesis={status.canGenerateSynthesis}
            onSynthesisPress={openSynthesis} synthesisDisabled={!subscriptionReady} requiresPlus={!canUseSynthesis}
            onReadSynthesisPress={openChat} variant="reflection" style={styles.recap} />

          <Text accessibilityRole="header" style={[styles.question, { color: tokens.text.primary }]}>{t('dream_categories.explore_angle')}</Text>
          <View>
            {status.progress.axes.map((axis, index) => {
              const iconColor = axis.id === 'emotions' ? colors.tags.mystical : axis.id === 'growth' ? colors.tags.calm : tokens.accent.text;
              return <React.Fragment key={axis.id}>
                {index > 0 ? <View style={[styles.separator, { backgroundColor: tokens.surface.border }]} /> : null}
                <Pressable testID={TID.Button.DreamCategory(axis.id)} accessibilityRole="button" accessibilityLabel={t(axis.titleKey)}
                  accessibilityHint={axis.completed ? t('dream_categories.resume_hint') : `${t(axis.promptKey)} ${t('dream_chat.draft.hint')}`}
                  onPress={() => axis.completed ? openChat() : router.push({ pathname: '/dream-chat/[id]', params: { ...getDreamRouteParams(dream), category: axis.id } })}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                  <IconSymbol name={CATEGORY_ICONS[axis.id]} size={24} color={iconColor} />
                  <View style={styles.rowCopy}>
                    <View style={styles.rowHeading}>
                      <Text style={[styles.rowTitle, { color: tokens.text.primary }]}>{t(axis.titleKey)}</Text>
                      {axis.completed ? <Text style={[styles.resume, { color: tokens.accent.text }]}>{t('dream_categories.resume')}</Text> : null}
                    </View>
                    <Text style={[styles.description, { color: tokens.text.secondary }]}>{t(axis.completed ? axis.descriptionKey : axis.promptKey)}</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={18} color={tokens.accent.text} />
                </Pressable>
              </React.Fragment>;
            })}
          </View>

          <Pressable onPress={openChat} testID={TID.Button.DreamFreeChat} accessibilityRole="button"
            style={({ pressed }) => [styles.openChat, pressed && styles.pressed]}>
            <IconSymbol name="bubble.left.and.bubble.right" size={18} color={tokens.accent.text} />
            <Text style={[styles.linkText, { color: tokens.accent.text }]}>
              {isDreamExplored(dream) ? t('dream_categories.view_chat') : t('dream_categories.free_chat_prompt')}
            </Text>
          </Pressable>
        </HeaderScrollView>
        {reading ? <AnalysisReadingModal dream={dream} imageUri={media.imageUrl} imageCacheKey={media.imageCacheKey}
          imageLoadFailed={media.error} onReloadImage={() => { setFailedImage(null); media.retry(); }} onClose={() => setReading(false)} /> : null}
      </View>
    </ScrollPerfProvider>
  );
}

const CONTENT_GUTTER = 32;
const CONTENT_MAX_WIDTH = 640;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: CONTENT_GUTTER, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start', marginLeft: -5 },
  backText: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.body.fontSize },
  title: { fontFamily: Fonts.fraunces.semiBold, fontSize: TypeScale.display.fontSize, lineHeight: 42, marginTop: 4 },
  dreamContext: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10 },
  largeTypeContext: { flexDirection: 'column', alignItems: 'flex-start' },
  thumbnail: { width: 90, height: 96, borderRadius: 12, flexShrink: 0 },
  dreamCopy: { flex: 1, minWidth: 0, alignSelf: 'stretch', justifyContent: 'center' },
  dreamTitle: { fontFamily: Fonts.fraunces.semiBold, fontSize: TypeScale.h2.fontSize, lineHeight: TypeScale.h2.lineHeight },
  readAnalysis: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginTop: 2, alignSelf: 'flex-start' },
  linkText: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, lineHeight: 20, flexShrink: 1 },
  exchangeSaved: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  question: { fontFamily: Fonts.fraunces.semiBold, fontSize: TypeScale.h2.fontSize, lineHeight: TypeScale.h2.lineHeight, marginTop: 18, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, minHeight: 64 },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowTitle: { fontFamily: Fonts.fraunces.semiBold, fontSize: TypeScale.h3.fontSize, lineHeight: TypeScale.h3.lineHeight, flexShrink: 1 },
  resume: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.caption.fontSize, lineHeight: 18 },
  description: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.bodySm.fontSize, lineHeight: 20, flexShrink: 1 },
  separator: { height: StyleSheet.hairlineWidth },
  recap: { marginTop: 8 },
  openChat: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, marginTop: 12 },
  pressed: { opacity: 0.7 },
});

export default withHeaderScroll(DreamCategoriesScreen);
