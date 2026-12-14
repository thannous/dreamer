import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Tabs, useNavigation } from 'expo-router';
import type { DrawerNavigationProp } from 'expo-router/drawer';
import React from 'react';
import {
  Platform,
  StyleSheet,
  Pressable,
  Text,
  useWindowDimensions,
  View,
  type ColorValue,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CompactTabBar, TabBar } from '@/constants/layout';

import { IconSymbol } from '@/components/ui';
import { usePressMotion } from '@/hooks/usePressMotion';
import { NavigationMaterial, Radius } from '@/constants/theme';
import { FontFamily } from '@/constants/typography';
import { useTranslation } from '@/context/LanguageContext';
import { TID } from '@/lib/testIDs';
import { useChromeTheme } from '@/hooks/useChromeTheme';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import { accessibleTabBarHeight, TAB_GRID_SCALE } from '@/hooks/useTabBarInset';

/**
 * Four tabs, in a pill that floats over the screen.
 *
 * The bar is absolutely positioned so the atmosphere keeps running underneath
 * it instead of stopping at a hard edge — which is the whole reason the surface
 * reads as glass. Nothing reserves that space in layout any more, so every tab
 * screen pads its scroll view by `useTabBarInset()`.
 */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type TabLabelProps = {
  children: string;
  color: ColorValue;
  compact: boolean;
  testID?: string;
};

/** Large text gets two rows of full-width names instead of broken words. */
export function needsTabGrid(fontScale: number) {
  return fontScale >= TAB_GRID_SCALE;
}

export function TabLabel({ children, color, compact, testID }: TabLabelProps) {
  return (
    <Text
      testID={testID}
      allowFontScaling
      maxFontSizeMultiplier={2}
      importantForAccessibility="no"
      accessibilityElementsHidden
      style={{
        color,
        fontFamily: FontFamily.medium,
        fontSize: compact ? 11 : 12,
        lineHeight: compact ? 14 : 16,
        textAlign: 'center',
      }}>
      {children}
    </Text>
  );
}

type RouterTabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

function tabIconName(routeName: string) {
  switch (routeName) {
    case 'breathe':
      return 'wind' as const;
    case 'search':
      return 'magnifyingglass' as const;
    case 'profile':
      return 'person' as const;
    default:
      return 'house' as const;
  }
}

/** A wrapping tab bar; React Navigation's stock label is hard-coded to one line. */
export function AccessibleTabBar({ state, descriptors, emitter, navigateToTab, insets }: RouterTabBarProps) {
  const { colors, mode } = useChromeTheme();
  const { width, fontScale } = useWindowDimensions();
  const { t } = useTranslation();
  const compact = useCompactLayout();
  const tabBar = compact ? CompactTabBar : TabBar;
  const material = NavigationMaterial[mode];
  const blurs = Platform.OS !== 'android';
  const tabBarHeight = accessibleTabBarHeight(tabBar.height, fontScale);
  const floatingBottom = Math.max(insets.bottom, tabBar.margin);
  const verticalPadding = compact ? 2 : 6;
  const iconSize = compact ? 20 : 22;
  const grid = needsTabGrid(fontScale);

  return (
    <View
      accessible={false}
      accessibilityRole="tablist"
      importantForAccessibility="no"
      testID="tabs.bar"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: tabBarHeight + floatingBottom,
        paddingBottom: floatingBottom + verticalPadding,
        paddingTop: verticalPadding,
      }}>
      <View pointerEvents="none" style={{
        position: 'absolute', left: tabBar.margin, right: tabBar.margin, top: 0,
        bottom: floatingBottom,
        borderColor: material.glass.rim, borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 36, overflow: 'hidden',
      }}>
        {blurs ? <BlurView intensity={70}
          tint={mode === 'dark' ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight'}
          style={StyleSheet.absoluteFill} /> : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: blurs ? material.glass.tint : material.glass.solid }]} />
        <LinearGradient colors={material.glass.highlight} end={{ x: 0.5, y: 0.6 }} style={StyleSheet.absoluteFill} />
      </View>
      <View className="flex-1 flex-row flex-wrap" style={{ paddingHorizontal: tabBar.margin }}>
        {state.routes.map((route) => {
          const focused = state.routes[state.index].key === route.key;
          const options = descriptors[route.key].options;
          const label = typeof options.title === 'string' ? options.title : route.name;
          const color = focused ? colors.textPrimary : colors.textTertiary;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              accessibilityState={{ selected: focused }}
              testID={options.tabBarButtonTestID}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              style={{
                width: (width - tabBar.margin * 2) / (grid ? 2 : 4),
                height: (tabBarHeight - verticalPadding * 2) / (grid ? 2 : 1),
                flexDirection: grid ? 'row' : 'column', gap: grid ? 6 : 0,
                minHeight: 48, alignItems: 'center', justifyContent: 'center',
              }}>
              {focused ? (
                <View pointerEvents="none" style={{
                  position: 'absolute', top: 0, bottom: 0, left: 3, right: 3,
                  borderRadius: 28, overflow: 'hidden', backgroundColor: material.active.fill,
                  borderColor: material.active.rim, borderWidth: StyleSheet.hairlineWidth,
                }}>
                  <LinearGradient colors={material.active.sheen} end={{ x: 0.5, y: 0.7 }} style={StyleSheet.absoluteFill} />
                </View>
              ) : null}
              <IconSymbol name={tabIconName(route.name)} color={color} size={iconSize} />
              <TabLabel
                compact={compact}
                color={color}
                testID={options.tabBarButtonTestID ? `${options.tabBarButtonTestID}.label` : undefined}>
                {compact && route.name === 'search' ? t('tabs.find') : label}
              </TabLabel>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Opens the drawer from anywhere in the tabs.
 *
 * Rendered here rather than in each of the four screens: it belongs to the tab
 * shell, not to any one screen, and the top-right corner is free on all of
 * them. This layout is the drawer's own screen, so `useNavigation` hands back
 * the drawer's navigation directly — no reaching for a parent by id.
 */
export function DrawerButton() {
  const { t } = useTranslation();
  const { colors, mode } = useChromeTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<DrawerNavigationProp<Record<string, undefined>>>();
  const { style, handlePressIn, handlePressOut } = usePressMotion({ surface: 'card' });

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={t('drawer.open')}
      testID="btn.drawer.open"
      onPress={() => navigation.openDrawer()}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      hitSlop={8}
      style={[style, { position: 'absolute', right: 20, top: insets.top + 8, zIndex: 20, height: 48, width: 48 }]}>
      <BlurView
        intensity={mode === 'dark' ? 32 : 40}
        tint={mode === 'dark' ? 'dark' : 'light'}
        style={{
          height: 48,
          width: 48,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: Radius.full,
          borderColor: colors.navbarBorder,
          borderWidth: 1,
          backgroundColor: colors.navbarBg,
          overflow: 'hidden',
        }}>
        <IconSymbol name="line.3.horizontal" size={19} color={colors.textPrimary} />
      </BlurView>
    </AnimatedPressable>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation();
  const compact = useCompactLayout();
  const iconSize = compact ? 20 : 22;

  return (
    <View className="flex-1">
      <Tabs
        tabBar={(props) => <AccessibleTabBar {...props} />}
          screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: 'transparent' },
          }}>
          <Tabs.Screen
            name="index"
            options={{
              title: t('tabs.home'),
              tabBarAccessibilityLabel: t('tabs.home'),
              tabBarButtonTestID: TID.Tab.Home,
            }}
          />
          <Tabs.Screen
            name="breathe"
            options={{
              title: t('tabs.breathe'),
              tabBarAccessibilityLabel: t('tabs.breathe'),
              tabBarButtonTestID: TID.Tab.Breathe,
              tabBarIcon: ({ color }) => <IconSymbol name="wind" color={color} size={iconSize} />,
            }}
          />
          <Tabs.Screen
            name="search"
            options={{
              title: t('tabs.search'),
              tabBarAccessibilityLabel: t('tabs.search'),
              tabBarButtonTestID: TID.Tab.Search,
              tabBarIcon: ({ color }) => (
                <IconSymbol name="magnifyingglass" color={color} size={iconSize} />
              ),
            }}
          />
          <Tabs.Screen
            name="profile"
            options={{
              title: t('tabs.profile'),
              tabBarAccessibilityLabel: t('tabs.profile'),
              tabBarButtonTestID: TID.Tab.Profile,
              tabBarIcon: ({ color }) => <IconSymbol name="person" color={color} size={iconSize} />,
            }}
          />
        </Tabs>

        <DrawerButton />
      </View>
  );
}
