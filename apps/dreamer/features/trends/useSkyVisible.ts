import { createContext, useEffect, useState } from 'react';
import { AppState, Platform, useWindowDimensions, type ViewInstance } from 'react-native';
import { measure, useAnimatedReaction, useAnimatedRef, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useHeaderScrollY } from '@/shared/ui/scrollDepth';

// A preview covers the scene without re-rendering every section of Trends.
export const SkyPreviewOpen = createContext(false);

/** Unlike the one-time section reveal, ambient motion stops when the picture leaves the screen. */
export function useSkyVisible(enabled: boolean) {
  const ref = useAnimatedRef<ViewInstance>();
  const [visible, setVisible] = useState(false);
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const { height } = useWindowDimensions();
  const y = useHeaderScrollY();
  const layout = useSharedValue(0);
  const observe = enabled && active;
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || !observe || !ref.current) return;
    // Touching the viewport boundary can be reported as intersecting with no visible pixels.
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.intersectionRatio >= 0.01), { threshold: 0.01 });
    observer.observe(ref.current as unknown as Element);
    return () => observer.disconnect();
  }, [observe, ref]);
  useAnimatedReaction(
    () => {
      if (Platform.OS === 'web' || !observe || !layout.get()) return null;
      // Measure on the UI runtime when the surrounding ScrollView moves. Cross to React only at an edge.
      y.get();
      const box = measure(ref);
      return !!box && box.pageY < height && box.pageY + box.height > 0;
    },
    (inView, previous) => {
      if (inView !== null && inView !== previous) scheduleOnRN(setVisible, inView);
    },
  );
  return { ref, visible: observe && visible, onLayout: () => layout.set(n => n + 1) };
}
