import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { Curve } from '@/constants/motion';
import { PLACE_SHOTS, type PlaceShot } from '@/components/place/lakeShader';

type PlaceState = {
  /** Seconds lived in the place. Shared, so two screens never show two different lakes. */
  time: SharedValue<number>;
  x: SharedValue<number>;
  y: SharedValue<number>;
  zoom: SharedValue<number>;
  /** 0 when a practice opens, 1 when it ends: where the moon stands. */
  moon: SharedValue<number>;
  aim: (shot: PlaceShot) => void;
  moveMoon: (ratio: number) => void;
};

const PlaceContext = createContext<PlaceState | null>(null);

/** Long enough to feel like settling down, never like a camera effect. */
const TRAVEL_MS = 6000;

function usePlaceState(): PlaceState {
  const time = useSharedValue(0);
  const x = useSharedValue<number>(PLACE_SHOTS.home.x);
  const y = useSharedValue<number>(PLACE_SHOTS.home.y);
  const zoom = useSharedValue<number>(PLACE_SHOTS.home.zoom);
  const moon = useSharedValue(0);

  const aim = useCallback((shot: PlaceShot) => {
    const to = PLACE_SHOTS[shot];
    const motion = { duration: TRAVEL_MS, easing: Curve.standard };
    x.set(withTiming(to.x, motion));
    y.set(withTiming(to.y, motion));
    zoom.set(withTiming(to.zoom, motion));
  }, [x, y, zoom]);
  const moveMoon = useCallback((ratio: number) => {
    const to = Number.isFinite(ratio) ? Math.min(Math.max(ratio, 0), 1) : 0;
    // The player reports twice a second: a linear second in between never stutters.
    // A seek or another session is a longer way to go.
    const far = Math.abs(moon.get() - to) > 0.02;
    moon.set(withTiming(to, far ? { duration: 1800, easing: Curve.standard } : { duration: 1000, easing: Curve.linear }));
  }, [moon]);

  return useMemo(() => ({ time, x, y, zoom, moon, aim, moveMoon }), [time, x, y, zoom, moon, aim, moveMoon]);
}

/** One place for the whole app: leaving a screen does not leave the lake. */
export function PlaceProvider({ children }: React.PropsWithChildren) {
  return <PlaceContext.Provider value={usePlaceState()}>{children}</PlaceContext.Provider>;
}

/** Safe outside the provider: a screen rendered alone keeps its own still place. */
export function usePlace(): PlaceState {
  const shared = useContext(PlaceContext);
  const own = usePlaceState();
  return shared ?? own;
}
