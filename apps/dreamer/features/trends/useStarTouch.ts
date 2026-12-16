import { useCallback, useRef } from 'react';
import type { GestureResponderEvent } from 'react-native';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';

import type { Placed } from './TrendsSkyField';

/** A tap this close to a star opens its dream: a finger, not a pixel. */
const REACH = 30;
/** A finger that travels farther than this before lifting was sliding over the sky, not tapping a star. */
const TAP_SLOP = 10;

/** Where a finger came down on the sky, and whether it has slid since. */
type Press = { x: number; y: number; slid: boolean };

/** A finger that ever strays past the slop was sliding, even if it comes back before lifting. */
const strayed = (press: Press, { nativeEvent }: GestureResponderEvent) =>
  press.slid || Math.hypot(nativeEvent.pageX - press.x, nativeEvent.pageY - press.y) > TAP_SLOP;

/** Both sky maps accept a finger or mouse tap, ignoring scrolls across the stars. */
export function useSkyTap(onTap: (x: number, y: number) => void) {
  const pressedAt = useRef<Press | null>(null);
  const pressIn = useCallback(({ nativeEvent }: GestureResponderEvent) => {
    pressedAt.current = { x: nativeEvent.pageX, y: nativeEvent.pageY, slid: false };
  }, []);
  const pressMove = useCallback((event: GestureResponderEvent) => {
    const press = pressedAt.current;
    if (press && strayed(press, event)) press.slid = true;
  }, []);
  const pick = useCallback((event: GestureResponderEvent) => {
    const press = pressedAt.current;
    pressedAt.current = null;
    if (press && strayed(press, event)) return;
    // A mouse click on the web carries its point as an offset in the element instead.
    const native = event.nativeEvent as GestureResponderEvent['nativeEvent'] & { offsetX?: number; offsetY?: number };
    const touchX = Number.isFinite(native.locationX) ? native.locationX : native.offsetX ?? Number.NaN;
    const touchY = Number.isFinite(native.locationY) ? native.locationY : native.offsetY ?? Number.NaN;
    onTap(touchX, touchY);
  }, [onTap]);
  return { onPressIn: pressIn, onPressMove: pressMove, onPress: pick };
}

export function useStarTouch(placed: readonly Placed[], next: { x: number; y: number } | null, { onOpenDream, onCaptureDream, onTouch }: {
  onOpenDream: (dream: DreamAnalysis) => void;
  onCaptureDream: () => void;
  onTouch: () => void;
}) {
  const tap = useCallback((touchX: number, touchY: number) => {
    onTouch();
    let nearest: Placed | undefined;
    let distance = REACH;
    for (const star of placed) {
      const away = Math.hypot(star.x - touchX, star.y - touchY);
      if (away < distance) {
        nearest = star;
        distance = away;
      }
    }
    // Today's empty star answers like a star: unless a real one is nearer, it starts tonight's dream.
    if (next && Math.hypot(next.x - touchX, next.y - touchY) < distance) onCaptureDream();
    else if (nearest) onOpenDream(nearest.dream);
  }, [next, onCaptureDream, onOpenDream, onTouch, placed]);
  const { onPressIn, onPressMove, onPress } = useSkyTap(tap);
  return { pressIn: onPressIn, pressMove: onPressMove, pick: onPress };
}
