import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';

import { useNavigationRailWidth } from '@/shared/design/ContentWindowContext';

/** Beside a navigation rail, a painting melts into the page's ground instead of stopping at a line. */
export function RailEdgeFade({ ground }: { ground: string }) {
  if (useNavigationRailWidth() <= 0) return null;
  return (
    <LinearGradient pointerEvents="none" start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
      colors={[ground, `${ground}99`, `${ground}00`]} locations={[0, 0.4, 1]}
      style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 96 }} />
  );
}
