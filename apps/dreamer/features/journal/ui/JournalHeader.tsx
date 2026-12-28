import React, { useState } from 'react';
import { Text, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeaderSignInLink } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { SearchBar } from '@/apps/dreamer/core/ui/SearchBar';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { TABLET_BREAKPOINT, TAB_BAR_MAX_WIDTH } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';
import { DreamerBackground } from '@/shared/ui/DreamerBackground';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { journalAppearance } from './journalAppearance';

interface JournalHeaderProps {
  query: string;
  onChangeQuery: (value: string) => void;
  searchRef: React.Ref<TextInputInstance>;
  onSettings: () => void;
  onSignIn?: (() => void) | null;
}

export function JournalHeader({ query, onChangeQuery, searchRef, onSettings, onSignIn }: JournalHeaderProps) {
  const { mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const { fontScale, width } = useContentWindow();
  const [focused, setFocused] = useState(false);
  const [height, setHeight] = useState(0);
  const expanded = focused || !!query;
  const scale = Math.min(1.4, Math.max(1, fontScale));
  const centered = ink.light && !onSignIn;
  const wrap = !!onSignIn && (width < 430 || scale > 1.1);
  // Keep the search on the opposite side from a variable-width sign-in link.
  const searchAtStart = centered || !!onSignIn;

  return (
    <View pointerEvents="box-none" style={{ backgroundColor: ink.paper, paddingTop: top + 8, paddingHorizontal: 16 }}
      onLayout={({ nativeEvent }) => { if (nativeEvent.layout.height > 0) setHeight(nativeEvent.layout.height); }}>
      <View className="absolute inset-0" style={{ opacity: 0.26 }} pointerEvents="none">
        <DreamerBackground scene="journal" height={height || top + 64} background={ink.paper} pinned fadeOnScroll={false} />
      </View>
      <View pointerEvents="box-none" className="min-h-14 flex-row items-center justify-between"
        style={{ flexWrap: wrap ? 'wrap' : 'nowrap' }}>
        <View className="min-w-0 flex-row items-center gap-2" pointerEvents="none"
          style={{ flex: wrap ? undefined : 1, width: wrap ? '100%' : undefined, justifyContent: centered ? 'center' : 'flex-start',
            paddingLeft: centered || (searchAtStart && !wrap && !expanded) ? 44 : 6,
            paddingRight: searchAtStart || expanded ? 0 : 44 }}>
          <Text accessibilityRole="header" className="shrink font-display" allowFontScaling={false}
            style={{ color: ink.title, fontSize: 35 * scale, lineHeight: 44 * scale, letterSpacing: -1 }}>
            {t('nav.journal')}
          </Text>
          {!ink.light && !onSignIn && width >= 360 && scale < 1.3 ? (
            <IconSymbol name="moon.stars.fill" size={20} color={ink.accent} />
          ) : null}
        </View>
        <View className="flex-row items-center gap-2" style={wrap ? { marginLeft: 'auto' } : undefined}>
          {onSignIn ? <HeaderSignInLink onPress={onSignIn} textStyle={{ color: ink.title }} /> : null}
          <PressableScale accessibilityRole="button" accessibilityLabel={t('nav.settings')}
            className="h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center" testID={TID.Button.HeaderJournalSettings} onPress={onSettings}>
            <IconSymbol name="gear" size={22} color={ink.title} />
          </PressableScale>
        </View>
      </View>
      {/* Keep one input mounted while typing, resizing, changing the theme or returning from a dream. */}
      <View style={expanded ? { marginBottom: 8, backgroundColor: ink.paper,
        ...(width >= TABLET_BREAKPOINT ? { width: '100%', maxWidth: TAB_BAR_MAX_WIDTH, alignSelf: 'center' } : null) } : {
        position: 'absolute', bottom: wrap ? 0 : 6, ...(searchAtStart ? { left: 16 } : { right: 60 }),
      }}>
        <SearchBar compactIconColor={ink.title} onFocusChange={setFocused}
          ref={searchRef} testID={TID.Component.SearchBar} inputTestID={TID.Input.SearchDreams}
          value={query} onChangeText={onChangeQuery} placeholder={t('journal.search_placeholder')} />
      </View>
    </View>
  );
}
