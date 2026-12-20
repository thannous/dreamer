import React from 'react';
import { Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NightSkyBand } from '@/apps/dreamer/core/ui/NightSkyBand';
import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { useQuickSettings } from '@/apps/dreamer/features/settings/QuickSettingsContext';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import type { DreamerScene } from '@/shared/design/dreamerArtwork';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { JournalHeaderShade } from './JournalPaintingEdge';
import { journalAppearance } from './journalAppearance';

/** The painting ends on the same paper as the reading below, including at dawn and dusk. */
export function JournalTabHeader({ scene, titleKey, settingsTestID, leadingSlot, openPainting = false, brand, onLargeWebText }: {
  scene: DreamerScene;
  titleKey: string;
  settingsTestID: string;
  leadingSlot?: React.ReactNode;
  openPainting?: boolean;
  brand?: boolean;
  onLargeWebText?: (large: boolean) => void;
}) {
  const { mode, ambience } = useTheme();
  const appearance = journalAppearance(mode, ambience);
  const { t } = useTranslation();
  const openQuickSettings = useQuickSettings();
  const insets = useSafeAreaInsets();
  const compact = useContentWindow().width < 360;
  const lineHeight = compact ? 38 : 44;
  const paintingEnd = insets.top + (openPainting ? 256 : 154);
  return (
    <View>
      <NightSkyBand scene={scene} background={appearance.paper} height={paintingEnd + 32}
        fadeEnd={paintingEnd} immersive fadeOnScroll={false} />
      {!appearance.light ? (
        <JournalHeaderShade paper={appearance.paper} height={insets.top + (openPainting ? 112 : 168)} />
      ) : null}
      <NoctaliaScreenHeader
        scene={scene}
        backdrop={false}
        brand={brand}
        titleKey={titleKey}
        titleSlot={(
          <Text accessibilityRole="header" className="text-center font-display"
            onLayout={Platform.OS === 'web' && onLargeWebText
              ? event => onLargeWebText(event.nativeEvent.layout.height >= lineHeight * 1.4)
              : undefined}
            style={{ marginTop: openPainting ? 120 : 20, color: appearance.title,
              fontSize: compact ? 31 : 36, lineHeight,
              textShadowColor: appearance.paper, textShadowRadius: 12 }}>
            {t(titleKey)}
          </Text>
        )}
        leadingSlot={leadingSlot}
        variant="tab"
        actions={[
          {
            icon: 'gear',
            onPress: openQuickSettings,
            accessibilityLabel: t('nav.settings'),
            testID: settingsTestID,
          },
        ]}
      />
    </View>
  );
}
