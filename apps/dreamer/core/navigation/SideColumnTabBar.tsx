import * as Haptics from 'expo-haptics';
import React, { useMemo } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { BAR_SHADOW, getBottomNavItems } from '@/apps/dreamer/core/navigation/NoctaliaBottomNav';
import { ActiveTabPill, TabBarGlass } from '@/shared/ui/TabBarGlass';
import { getSideColumnBarLayout } from '@/apps/dreamer/core/navigation/tabBarMetrics';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { BOTTOM_NAVIGATION_MAX_FONT_SIZE_MULTIPLIER } from '@/shared/design/layout';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useAnalysisActivity } from '@/apps/dreamer/core/AnalysisActivityContext';
import type { SideColumn, SideColumnTabBar as SideColumnTabBarState } from '@/apps/dreamer/core/navigation/SideColumnTabBarContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';

/**
 * The navigation in the iPhone Duo's side column, drawn by the root shell, or in the rail of
 * a tablet on its side, drawn beside the page: the same five destinations, glass and active
 * lens as the floating bar, stood on end.
 */
export function SideColumnTabBar({ column, bar, windowHeight, bottomInset }: {
  column: SideColumn;
  bar: SideColumnTabBarState;
  windowHeight: number;
  bottomInset: number;
}) {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  // Capture doubles as the indicator of a dream analysis running in the background.
  const { activeAnalysis } = useAnalysisActivity();
  const layout = getSideColumnBarLayout({
    columnWidth: column.width, height: windowHeight, bottomInset, fontScale, rail: column.rail,
  });
  const items = getBottomNavItems(t, { compactLabels: layout.compactLabels, addDreamIcon: bar.captureIcon ?? 'pencil' });
  const labelWidth = layout.barWidth - layout.padding * 2 - 4;

  return (
    <View
      pointerEvents="box-none"
      testID={TID.Component.SideColumnTabBar}
      style={{ position: 'absolute', top: 0, bottom: 0, width: column.width, [column.side]: 0 }}
    >
      <View
        accessibilityRole="tablist"
        style={[
          BAR_SHADOW,
          {
            position: 'absolute',
            bottom: layout.bottom,
            left: layout.inset,
            width: layout.barWidth,
            height: layout.barHeight,
            padding: layout.padding,
            borderRadius: layout.borderRadius,
            borderColor: noctalia.nav.glass.rim,
            borderWidth: StyleSheet.hairlineWidth,
          },
        ]}
      >
        <TabBarGlass borderRadius={layout.borderRadius} />
        {items.map((item) => {
          const isCenter = item.key === 'addDream';
          const isActive = item.key === bar.activeKey;
          return (
            <Pressable
              key={item.key}
              onPress={isActive ? (isCenter ? bar.onCapturePress : undefined) : () => bar.onSelect(item.key)}
              // A haptic marks a change of tab, or the open centre tab's capture. Pressing any other open tab changes nothing.
              onPressIn={Platform.OS === 'ios' && (!isActive || (isCenter && bar.onCapturePress))
                ? () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } : undefined}
              accessibilityRole="tab"
              aria-selected={isActive}
              aria-busy={isCenter ? Boolean(activeAnalysis) : undefined}
              accessibilityState={{ selected: isActive, busy: isCenter ? Boolean(activeAnalysis) : undefined }}
              accessibilityLabel={item.accessibilityLabel}
              accessibilityHint={isActive && isCenter && bar.onCapturePress ? bar.capturePressHint : undefined}
              testID={item.testID}
              style={{ height: layout.cellHeight }}
              className="w-full items-center justify-center gap-[2px] active:opacity-[0.72]"
            >
              {isActive ? (
                <ActiveTabPill style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: layout.pillRadius }} />
              ) : null}
              {isCenter ? (
                <View
                  className="items-center justify-center bg-champagne"
                  style={{ width: layout.captureSize, height: layout.captureSize, borderRadius: layout.captureSize / 2 }}
                >
                  {activeAnalysis ? (
                    <ActivityIndicator size="small" color={noctalia.action.primaryText} />
                  ) : (
                    <IconSymbol size={20} name={item.icon} color={noctalia.action.primaryText} />
                  )}
                </View>
              ) : (
                <View className="h-7 items-center justify-center">
                  <IconSymbol
                    size={24}
                    name={isActive && item.activeIcon ? item.activeIcon : item.icon}
                    color={isActive ? noctalia.nav.active : noctalia.nav.inactive}
                  />
                </View>
              )}
              <Text
                accessible={false}
                className={`text-center font-sans-medium ${isActive ? 'text-nav-active' : 'text-nav-inactive'}`}
                style={{
                  width: labelWidth,
                  height: layout.labelHeight,
                  fontSize: layout.labelFontSize,
                  lineHeight: layout.labelLineHeight,
                }}
                numberOfLines={1}
                ellipsizeMode="tail"
                adjustsFontSizeToFit
                maxFontSizeMultiplier={BOTTOM_NAVIGATION_MAX_FONT_SIZE_MULTIPLIER}
                minimumFontScale={0.75}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
