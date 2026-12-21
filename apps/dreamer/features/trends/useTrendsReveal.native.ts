import { useCallback, useState } from 'react';
import { useWindowDimensions, type ViewInstance } from 'react-native';
import { measure, useAnimatedReaction, useAnimatedRef, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useHeaderScrollY } from '@/shared/ui/scrollDepth';

/**
 * Native: measure section tops on the UI thread after layout, then compare the
 * scroll offset there. Only a newly visible section needs a JavaScript call.
 * Window/section/content layout invalidates the cached positions; a period change
 * keeps sections that have already lit, just as revisiting the tab does.
 */
export function useTrendsReveal(enabled: boolean, skyEnabled: boolean) {
  const { height } = useWindowDimensions();
  const scrollY = useHeaderScrollY();
  const nightsRef = useAnimatedRef<ViewInstance>();
  const skyRef = useAnimatedRef<ViewInstance>();
  const layout = useSharedValue(0);
  const tops = useSharedValue<(number | null)[]>([null, null]);
  const revealed = useSharedValue(0);
  const [lit, setLit] = useState(0);
  const required = skyEnabled ? 3 : 1;
  const light = useCallback((mask: number) => { setLit((current) => current | mask); }, []);
  const onRevealLayout = useCallback(() => { layout.set((version) => version + 1); }, [layout]);

  useAnimatedReaction(
    () => enabled && (lit & required) !== required ? { y: scrollY.get(), layout: layout.get() } : null,
    (frame, previous) => {
      if (!frame) return;
      const before = revealed.get();
      if ((before & required) === required) return;
      const positions = !previous || frame.layout !== previous.layout
        ? [null, null] : [...tops.get()];
      let mask = before;
      // Only unlit, mounted sections are measured. Once known, a top stays valid
      // until layout changes; scrolling itself performs no native measurement.
      if (!(mask & 1)) {
        const box = positions[0] === null ? measure(nightsRef) : null;
        if (box && box.height > 0) positions[0] = box.pageY + frame.y;
        if (positions[0] !== null && positions[0] - frame.y < height - 80) mask |= 1;
      }
      if (skyEnabled && !(mask & 2)) {
        const box = positions[1] === null ? measure(skyRef) : null;
        if (box && box.height > 0) positions[1] = box.pageY + frame.y;
        if (positions[1] !== null && positions[1] - frame.y < height - 80) mask |= 2;
      }
      tops.set(positions);
      if (mask !== before) {
        revealed.set(mask);
        scheduleOnRN(light, mask);
      }
    },
  );

  return {
    nightsRef, skyRef,
    nightsLit: Boolean(lit & 1), skyLit: Boolean(lit & 2),
    onRevealLayout,
    onRevealScroll: undefined,
  };
}
