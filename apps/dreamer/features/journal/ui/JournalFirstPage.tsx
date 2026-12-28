import React, { useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { IoniconGlyph } from '@/shared/ui/IoniconGlyph';
import { NightSkyBand } from '@/apps/dreamer/core/ui/NightSkyBand';
import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';

import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { isTabletWindow } from '@/shared/design/layout';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { journalAppearance } from './journalAppearance';

/** The same journal and pen as the save animation's, cut out so one image sits on both grounds. */
const NOTEBOOK = require('@/assets/images/journal-first-page.webp');
/**
 * Everything on the page but the notebook, in points at the default text size: the top
 * padding, icon, title, body, the spacer's minimum, the buttons, the six gaps between
 * them and the foot's padding. On a short window (a tablet on its side) the notebook
 * takes only what is left, so the button stands above the tab bar without scrolling.
 */
const PAGE_WITHOUT_ART = 32 + 25 + 70 + 44 + 12 + 56 + 44 + 6 * 16 + 24;
const MIN_ART_HEIGHT = 80;

type JournalFirstPageProps = {
  bottomInset: number;
  onStartDream: () => void;
  onStartRememberedDream: () => void;
  onSettings: () => void;
};

/** Only shown after a complete, successful read confirms an unfiltered empty journal. */
export function JournalFirstPage({ bottomInset, onStartDream, onStartRememberedDream, onSettings }: JournalFirstPageProps) {
  const { colors, mode, ambience } = useTheme();
  const tokens = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();
  const { width, height, fontScale } = useContentWindow();
  const [contentHeight, setContentHeight] = useState(0);
  // A phone's button waits at the foot, near the thumb. A tablet's page is far taller than what
  // it holds: the notebook grows and the whole stands together in the middle.
  const tablet = isTabletWindow(width, height);
  // It also lies on the journal's own paper, which the navigation beside it is drawn on.
  const paper = tablet ? journalAppearance(mode, ambience).paper : undefined;
  const [headerHeight, setHeaderHeight] = useState(0);
  const artCap = fontScale > 1.2 ? 180 : tablet ? 320 : 240;
  const artMaxHeight = contentHeight > 0
    ? Math.max(MIN_ART_HEIGHT, Math.min(artCap, contentHeight - PAGE_WITHOUT_ART * Math.max(1, fontScale)))
    : artCap;

  return (
    <View className="flex-1 bg-ink" style={paper ? { paddingBottom: bottomInset, backgroundColor: paper } : { marginBottom: bottomInset }}>
      <View onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
      {paper ? (
        <NightSkyBand height={headerHeight + 40} background={paper} fadeEnd={headerHeight || undefined} fadeOnScroll={false} />
      ) : null}
      <NoctaliaScreenHeader
        titleKey="nav.journal"
        variant="tab"
        brand={false}
        backdrop={!paper}
        actions={[{
          icon: 'gear',
          onPress: onSettings,
          accessibilityLabel: t('nav.settings'),
          testID: TID.Button.HeaderJournalSettings,
        }]}
      />
      </View>
      <ScrollView
        testID="journal-first-page"
        className="flex-1 bg-ink"
        style={paper ? { backgroundColor: paper } : undefined}
        onLayout={(event) => setContentHeight(event.nativeEvent.layout.height)}
        contentContainerStyle={{ minHeight: contentHeight, paddingBottom: 24 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <View className="w-full max-w-[560px] flex-1 self-center px-6">
          <View className={tablet ? 'flex-1 justify-center gap-4 pt-8' : 'flex-1 gap-4 pt-8'}>
            <IoniconGlyph name="book-outline" size={25} color={tokens.text.secondary} />
            <Text accessibilityRole="header" className="font-display text-[28px] leading-[35px] text-ivory">
              {t('journal.first_page.title')}
            </Text>
            <Image
              testID="journal-first-page-art"
              source={NOTEBOOK}
              contentFit="contain"
              accessible={false}
              importantForAccessibility="no"
              style={{ width: '100%', alignSelf: 'center', aspectRatio: 1.5, maxHeight: artMaxHeight }}
            />
            <Text className="font-sans text-[15px] leading-[22px] text-ivory-muted">
              {t('journal.first_page.body')}
            </Text>
            <View className={tablet ? 'min-h-3' : 'min-h-3 flex-1'} />
            <Pressable
              testID={TID.Button.EmptyStartDream}
              accessibilityRole="button"
              accessibilityLabel={t('journal.first_page.cta')}
              onPress={onStartDream}
              className="min-h-14 flex-row items-center justify-between gap-3 rounded-[18px] bg-champagne px-5 py-4 active:opacity-80"
            >
              <Text className="min-w-0 flex-1 font-sans-medium text-[16px] leading-[22px] text-on-champagne">
                {t('journal.first_page.cta')}
              </Text>
              <IoniconGlyph name="arrow-forward" size={22} color={tokens.action.primaryText} />
            </Pressable>
            <Pressable
              testID={TID.Button.EmptyStartRememberedDream}
              accessibilityRole="button"
              accessibilityLabel={t('journal.empty.remembered_cta')}
              onPress={onStartRememberedDream}
              className="min-h-11 flex-row items-center justify-center gap-2 active:opacity-70"
            >
              <IconSymbol name="clock" size={18} color={tokens.accent.text} />
              <Text className="shrink text-center font-sans-medium text-[15px] leading-[22px] text-champagne-on">
                {t('journal.empty.remembered_cta')}
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
