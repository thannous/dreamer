import React from 'react';
import { Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NightSkyBand } from '@/apps/dreamer/core/ui/NightSkyBand';
import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { useQuickSettings } from '@/apps/dreamer/features/settings/QuickSettingsContext';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import type { DreamerScene } from '@/shared/design/dreamerArtwork';
import { isTabletWindow } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { JournalHeaderShade } from './JournalPaintingEdge';
import { journalAppearance } from './journalAppearance';

/** The painting's height below the status bar on a phone. */
const PAINTING_HEIGHT = 154;

/**
 * How much deeper the painting opens on a tablet, where a phone's band would be a ribbon
 * without its moon. A tablet on its side has little height to give and opens less.
 */
export function getTabPaintingRise(width: number, height: number): number {
  if (!isTabletWindow(width, height)) return 0;
  return Math.round(Math.max(0, Math.min(300, width * 0.3, height * 0.24) - PAINTING_HEIGHT));
}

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
  const { width, height } = useContentWindow();
  const compact = width < 360;
  const lineHeight = compact ? 38 : 44;
  const tablet = isTabletWindow(width, height);
  const rise = getTabPaintingRise(width, height);
  const paintingEnd = insets.top + (openPainting ? 256 : PAINTING_HEIGHT) + rise;
  // The scenes hang from their foot. On a tablet the band is as deep as the scene, under the
  // page's paper, so what shows above the title is its moon and not its horizon.
  const bandHeight = Math.round(Math.max(paintingEnd + 32, tablet ? width * 0.6 : 0));
  return (
    <View>
      <NightSkyBand scene={scene} background={appearance.paper} height={bandHeight}
        fadeEnd={paintingEnd} immersive fadeOnScroll={false} />
      {!appearance.light ? (
        // Deeper, the painting has faded by its title and only the row above it needs the shade.
        <JournalHeaderShade paper={appearance.paper} height={insets.top + (openPainting || tablet ? 112 : 168)} />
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
            style={{ marginTop: (openPainting ? 120 : 20) + rise, color: appearance.title,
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
