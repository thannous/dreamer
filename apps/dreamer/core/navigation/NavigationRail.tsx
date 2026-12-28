import { LinearGradient } from 'expo-linear-gradient';
import { usePathname } from 'expo-router';
import React, { useState, type ComponentType, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SideColumnTabBar } from '@/apps/dreamer/core/navigation/SideColumnTabBar';
import {
  SideColumnTabBarProvider,
  getNavigationKey,
  pickTabBarFor,
  useSideColumnRegistry,
  useSideColumnTabBarRegistry,
  type NavigationKey,
  type SideColumn,
  type SideColumnTabBarOwner,
} from '@/apps/dreamer/core/navigation/SideColumnTabBarContext';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { NavigationRailGutter, useContentWindow } from '@/shared/design/ContentWindowContext';
import { NAVIGATION_RAIL_WIDTH, hasNavigationRail } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';

const RAIL: SideColumn = { side: 'left', width: NAVIGATION_RAIL_WIDTH, rail: true };

/**
 * The destination the rail shows. The tabs stay mounted, and in sight during a transition,
 * under Capture or a dream pushed above them: their rail keeps the tab they were left on.
 */
function useActiveKey(owner: SideColumnTabBarOwner): NavigationKey {
  const current = getNavigationKey(usePathname());
  const [lastTab, setLastTab] = useState<NavigationKey>('home');
  if (owner === 'recording') return 'addDream';
  if (!current || current === 'addDream') return lastTab;
  if (current !== lastTab) setLastTab(current);
  return current;
}

/**
 * Stands the navigation beside a screen that has one, on a tablet lying on its side. Unlike
 * the iPhone Duo's column, which the system keeps on every screen, the rail belongs to the
 * screen: a dream or the settings opened above it take the whole window, and nothing under
 * them changes width. The screen hands its navigation over as it does to the Duo's column,
 * and reads its own width with `useContentWindow`.
 */
export function NavigationRail({ owner, children }: { owner: SideColumnTabBarOwner; children: ReactNode }) {
  const { width, height } = useContentWindow();
  const insets = useSafeAreaInsets();
  const { mode, ambience } = useTheme();
  const { paper } = journalAppearance(mode, ambience);
  const activeKey = useActiveKey(owner);
  const shell = useSideColumnRegistry();
  // The iPhone Duo's column already takes the navigation.
  const rail = !shell.column && hasNavigationRail(width, height) ? RAIL : null;
  const { entries, value } = useSideColumnTabBarRegistry(rail);
  const bar = rail ? pickTabBarFor(entries, activeKey) : null;

  const railWidth = rail?.width ?? 0;
  // One tree with or without the rail: turning the tablet must not remount the screen.
  return (
    <View className="flex-1" style={{ paddingLeft: railWidth, backgroundColor: paper }}>
      {/* The page's own paper goes on under the rail, so nothing marks where one ends. The
          Journal's list lies on a plain ground: there the grain fades out before it. */}
      {rail ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: railWidth }}>
          <JournalPaper />
          {activeKey === 'journal' ? (
            <LinearGradient colors={[`${paper}00`, paper]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: railWidth / 2 }} />
          ) : null}
        </View>
      ) : null}
      <View className="min-w-0 flex-1">
        <SideColumnTabBarProvider value={rail ? value : shell}>
          <NavigationRailGutter width={railWidth}>{children}</NavigationRailGutter>
        </SideColumnTabBarProvider>
      </View>
      {rail && bar ? <SideColumnTabBar column={rail} bar={bar} windowHeight={height} bottomInset={insets.bottom} /> : null}
    </View>
  );
}

/** The screen with the navigation rail beside it, where the window has room for one. */
export function withNavigationRail<Props extends object>(Screen: ComponentType<Props>, owner: SideColumnTabBarOwner) {
  function ScreenWithNavigationRail(props: Props) {
    return (
      <NavigationRail owner={owner}>
        <Screen {...props} />
      </NavigationRail>
    );
  }
  ScreenWithNavigationRail.displayName = `WithNavigationRail(${Screen.displayName ?? Screen.name})`;
  return ScreenWithNavigationRail;
}
