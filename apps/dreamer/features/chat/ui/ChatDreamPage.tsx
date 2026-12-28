import { Image, type ImageSource } from 'expo-image';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getPictureCachePolicy } from '@/apps/dreamer/core/dream/images';
import { getDreamThemeLabel, getDreamTypeLabel } from '@/apps/dreamer/core/dream/labels';
import { userTextDirectionStyle } from '@/apps/dreamer/core/dream/textDirection';
import { formatLocaleDate } from '@/apps/dreamer/core/lib/dateUtils';
import { getFormattingLocale } from '@/apps/dreamer/core/lib/locale';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { getDreamPagePaintingHeight } from '@/apps/dreamer/features/chat/paintingHeight';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { Fonts } from '@/shared/design/theme';
import { TypeScale } from '@/shared/design/typeScale';
import { DreamerArtworkWindow } from '@/shared/ui/DreamerBackground';
import { PressableScale } from '@/shared/ui/motion';
import { useTranslation } from '@/shared/i18n/useTranslation';

type ChatDreamPageProps = {
  dream: DreamAnalysis;
  image?: ImageSource | null;
  /** The page's own width, beside the conversation. */
  width: number;
  /** Prepares a question about a symbol in the composer; the person sends it, or edits it first. */
  onAskAboutSymbol: (symbol: string) => void;
  disabled?: boolean;
};

const PAGE_MARGIN = 24;

/**
 * The left-hand page of the conversation on two facing pages (a tablet, the open Duo): the
 * dream stays in view, its painting, name and quote, and its symbols one tap from a question.
 */
export function ChatDreamPage({ dream, image, width, onAskAboutSymbol, disabled = false }: ChatDreamPageProps) {
  const insets = useSafeAreaInsets();
  const paintingHeight = getDreamPagePaintingHeight(width - PAGE_MARGIN * 2, useContentWindow());
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t, currentLang } = useTranslation();
  const facets = [
    getDreamTypeLabel(dream.dreamType, t),
    getDreamThemeLabel(dream.theme, t),
    formatLocaleDate(dream.id, getFormattingLocale(currentLang ?? 'en'), { day: 'numeric', month: 'long', year: 'numeric' }),
  ].filter(Boolean).join(' · ');
  const symbols = (dream.symbols ?? []).map((symbol) => symbol.name.trim()).filter(Boolean);
  const title = dream.title.trim() || t('journal.detail.untitled_dream');
  // A painting that fails to load gives way to the bundled one, never to an empty frame.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const painting = image?.uri && image.uri !== failedUri ? image : null;

  return (
    <ScrollView
      testID="chat.dreamPage"
      style={[styles.page, { backgroundColor: noctalia.surface.soft, borderRightColor: noctalia.surface.border }]}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 68, paddingBottom: insets.bottom + 24 }]}
      showsVerticalScrollIndicator={false}
    >
      {/* The bundled painting sizes itself: shallower with very large text, it leaves no gap. */}
      <View style={[styles.painting, painting && { height: paintingHeight }]}>
        {painting
          ? <Image source={painting} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy={getPictureCachePolicy(painting.uri)}
              onError={() => setFailedUri(painting.uri ?? null)} />
          : <DreamerArtworkWindow scene="dialogue" maxHeight={paintingHeight} />}
      </View>
      {/* A long name keeps to four lines, so the symbols stay on the page. */}
      <Text accessibilityRole="header" numberOfLines={4} accessibilityLabel={title}
        style={[styles.title, { color: noctalia.text.primary }, userTextDirectionStyle(title)]}>
        {title}
      </Text>
      {facets ? <Text style={[styles.facets, { color: noctalia.text.secondary }]}>{facets}</Text> : null}
      {dream.shareableQuote ? (
        <Text style={[styles.quote, { color: noctalia.text.secondary }, userTextDirectionStyle(dream.shareableQuote)]}>
          {t('common.quoted', { text: dream.shareableQuote })}
        </Text>
      ) : null}
      {symbols.length > 0 ? (
        <View style={styles.symbols}>
          <Text style={[styles.hint, { color: noctalia.accent.text }]}>{t('dream_chat.spread.symbols_hint')}</Text>
          <View style={styles.chips}>
            {symbols.map((symbol) => (
              <PressableScale
                key={symbol}
                onPress={() => onAskAboutSymbol(symbol)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={t('dream_chat.ask_about_symbol', { symbol })}
                accessibilityHint={t('dream_chat.draft.hint')}
                style={[styles.chip, {
                  backgroundColor: noctalia.surface.raised,
                  borderColor: noctalia.surface.border,
                  opacity: disabled ? 0.5 : 1,
                }]}
              >
                <Text style={[styles.chipLabel, { color: noctalia.text.primary }]}>{symbol}</Text>
              </PressableScale>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { borderRightWidth: StyleSheet.hairlineWidth },
  content: { paddingHorizontal: PAGE_MARGIN, gap: 12 },
  painting: { borderRadius: 16, overflow: 'hidden' },
  title: { fontFamily: Fonts.fraunces.semiBold, fontSize: TypeScale.h2.fontSize, lineHeight: 30 },
  facets: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.bodySm.fontSize, lineHeight: 20 },
  quote: { fontFamily: Fonts.lora.regularItalic, fontSize: TypeScale.body.fontSize, lineHeight: 24 },
  symbols: { gap: 8, marginTop: 8 },
  hint: { fontFamily: Fonts.outfit.medium, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', borderRadius: 22, borderWidth: 1, paddingHorizontal: 14 },
  chipLabel: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.bodySm.fontSize, lineHeight: 20 },
});
