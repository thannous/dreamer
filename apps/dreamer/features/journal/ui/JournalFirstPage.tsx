import React, { useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { IoniconGlyph } from '@/shared/ui/IoniconGlyph';
import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';

import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';

/** The same journal and pen as the save animation's, cut out so one image sits on both grounds. */
const NOTEBOOK = require('@/assets/images/journal-first-page.webp');

type JournalFirstPageProps = {
  bottomInset: number;
  onStartDream: () => void;
  onSettings: () => void;
};

/** Only shown after a complete, successful read confirms an unfiltered empty journal. */
export function JournalFirstPage({ bottomInset, onStartDream, onSettings }: JournalFirstPageProps) {
  const { colors, mode } = useTheme();
  const tokens = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const [contentHeight, setContentHeight] = useState(0);

  return (
    <View className="flex-1 bg-ink" style={{ marginBottom: bottomInset }}>
      <NoctaliaScreenHeader
        titleKey="nav.journal"
        variant="tab"
        brand={false}
        actions={[{
          icon: 'gear',
          onPress: onSettings,
          accessibilityLabel: t('nav.settings'),
          testID: TID.Button.HeaderJournalSettings,
        }]}
      />
      <ScrollView
        testID="journal-first-page"
        className="flex-1 bg-ink"
        onLayout={(event) => setContentHeight(event.nativeEvent.layout.height)}
        contentContainerStyle={{ minHeight: contentHeight, paddingBottom: 24 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <View className="w-full max-w-[560px] flex-1 self-center px-6">
          <View className="flex-1 gap-4 pt-8">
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
              style={{ width: '100%', alignSelf: 'center', aspectRatio: 1.5, maxHeight: fontScale > 1.2 ? 180 : 240 }}
            />
            <Text className="font-sans text-[15px] leading-[22px] text-ivory-muted">
              {t('journal.first_page.body')}
            </Text>
            <View className="min-h-3 flex-1" />
            <Pressable
              testID={TID.Button.EmptyStartRememberedDream}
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
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
