import {
  Canvas, Fill, FilterMode, ImageShader, MipmapMode, Shader, Skia, useImage, type SkRuntimeEffect,
} from '@shopify/react-native-skia';
import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  SensorType,
  useAnimatedSensor,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Duration } from '@/constants/motion';
import { useBreath } from '@/context/BreathContext';
import { usePlace } from '@/context/PlaceContext';

import { LAKE, LAKE_SHADER, moonOffset } from './lakeShader';

const NIGHT = require('@/assets/places/lake-night.webp');
const MOON = require('@/assets/places/lake-moon.webp');
const MAP = require('@/assets/places/lake-map.png');
const PAINTING = { x: 0, y: 0, width: LAKE.width, height: LAKE.height };
const SAMPLING = { filter: FilterMode.Linear, mipmap: MipmapMode.None };
/** Water this slow gains nothing from sixty images a second; the battery does. */
const FRAME_MS = 32;
const CLOSED_EYES_FRAME_MS = 64;

let compiled: SkRuntimeEffect | null | undefined;
/** Compiled once, on first sight: a phone that refuses it keeps the still painting. */
function lakeEffect() {
  if (compiled === undefined) {
    try {
      compiled = Skia.RuntimeEffect.Make(LAKE_SHADER);
    } catch {
      compiled = null;
    }
  }
  return compiled;
}

type Lean = { x: SharedValue<number>; y: SharedValue<number> };

/** How far the phone leans from its usual hold, -1 to 1. */
function leaning(value: number) {
  'worklet';
  return Math.max(-1, Math.min(1, value / 2.8));
}

/** Mounted only while the lake is on screen, so the sensor sleeps with it. */
function TiltSource({ lean }: { lean: Lean }) {
  const { sensor } = useAnimatedSensor(SensorType.GRAVITY, { interval: FRAME_MS });
  const rest = useSharedValue<[number, number] | null>(null);
  useFrameCallback(({ timeSincePreviousFrame }) => {
    const { x, z } = sensor.get();
    if (x === 0 && z === 0) return;
    const elapsed = Math.min(timeSincePreviousFrame ?? 0, 100);
    const [fromX, fromZ] = rest.get() ?? [x, z];
    // However the phone is held becomes level again within a few seconds.
    const settle = 1 - Math.exp(-elapsed / 5000);
    const follow = 1 - Math.exp(-elapsed / 220);
    rest.set([fromX + (x - fromX) * settle, fromZ + (z - fromZ) * settle]);
    lean.x.set(lean.x.get() + (leaning(x - fromX) - lean.x.get()) * follow);
    lean.y.set(lean.y.get() + (leaning(z - fromZ) - lean.y.get()) * follow);
  });
  return null;
}

type Props = { width: number; height: number; live: boolean; eyesClosed?: boolean };

export function LivingLake({ width, height, live, eyesClosed = false }: Props) {
  const place = usePlace();
  const { progress } = useBreath();
  const night = useImage(NIGHT);
  const moonlight = useImage(MOON);
  const map = useImage(MAP);
  const effect = lakeEffect();
  const ready = !!(night && moonlight && map && effect);

  const leanX = useSharedValue(0);
  const leanY = useSharedValue(0);
  const waited = useSharedValue(0);
  const every = eyesClosed ? CLOSED_EYES_FRAME_MS : FRAME_MS;
  // Every moving value is read here, at one pace. Reading them in the uniforms
  // would redraw the lake at each change of each of them.
  const [first] = React.useState(() => [0, 0.5, 0, 0, place.x.get(), place.y.get(), place.zoom.get(), place.moon.get()]);
  const scene = useSharedValue(first);
  const clock = useFrameCallback(({ timeSincePreviousFrame }) => {
    const elapsed = waited.get() + Math.min(timeSincePreviousFrame ?? 0, 100);
    if (elapsed < every) {
      waited.set(elapsed);
      return;
    }
    waited.set(0);
    place.time.set(place.time.get() + elapsed / 1000);
    scene.set([
      place.time.get(), progress.get(), leanX.get(), leanY.get(),
      place.x.get(), place.y.get(), place.zoom.get(), place.moon.get(),
    ]);
  }, false);
  useEffect(() => {
    clock.setActive(live && ready);
    return () => clock.setActive(false);
  }, [clock, live, ready]);

  const uniforms = useDerivedValue(() => {
    const [time, breath, tiltX, tiltY, x, y, zoom, moon] = scene.get();
    return {
      size: [width, height], time, breath, tilt: [tiltX, tiltY], moon: moonOffset(moon), glow: 1 - 0.3 * moon * moon,
      camera: [x, y, zoom],
    };
  });

  const shown = useSharedValue(0);
  useEffect(() => {
    if (ready) shown.set(withTiming(1, { duration: Duration.slow }));
  }, [ready, shown]);
  const appear = useAnimatedStyle(() => ({ opacity: shown.get() }));

  if (!ready) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, appear]}>
      {live ? <TiltSource lean={{ x: leanX, y: leanY }} /> : null}
      <Canvas style={StyleSheet.absoluteFill}>
        <Fill>
          <Shader source={effect} uniforms={uniforms}>
            <ImageShader image={night} fit="fill" rect={PAINTING} sampling={SAMPLING} />
            <ImageShader image={moonlight} fit="fill" rect={PAINTING} sampling={SAMPLING} />
            <ImageShader image={map} fit="fill" rect={PAINTING} sampling={SAMPLING} />
          </Shader>
        </Fill>
      </Canvas>
    </Animated.View>
  );
}
