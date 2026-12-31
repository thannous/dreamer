import { Image, type ImageProps } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { useBackgroundMotion } from '@/components/atmosphere/VideoBackground';
import type { MeditationWorld } from '@/constants/worlds';
import { usePlace } from '@/context/PlaceContext';

import { LAKE, PLACE_SHOTS, type PlaceShot } from './lakeShader';
import { LivingLake } from './LivingLake';

type Props = {
  world: MeditationWorld;
  shot: PlaceShot;
  /** How far the practice is, 0 to 1. Leave out when something else moves the moon. */
  moon?: number;
  eyesClosed?: boolean;
  testID?: string;
};

/**
 * The world as somewhere to be: its painting fills the screen and stays there from the
 * home to the end of a practice. The still painting is the ground of it. It is all that
 * shows on the web, when motion is reduced and when moving backgrounds are off.
 */
export function Place({ world, shot, moon, eyesClosed, testID = 'place' }: Props) {
  const { width, height } = useWindowDimensions();
  const { allowed, enabled, isFocused } = useBackgroundMotion();
  const { aim, moveMoon } = usePlace();

  useEffect(() => {
    if (isFocused) aim(shot);
  }, [aim, isFocused, shot]);
  useEffect(() => {
    if (isFocused && moon !== undefined) moveMoon(moon);
  }, [isFocused, moon, moveMoon]);

  const camera = PLACE_SHOTS[shot];
  const scale = Math.max(width / LAKE.width, height / LAKE.height) * camera.zoom;
  // On a wide window the painting ends before the camera does: hold it against its edge.
  const hold = (offset: number, painted: number, screen: number) => Math.min(0, Math.max(offset, screen - painted));
  const paper = world.atmosphere.scrimColor;

  return (
    <View testID={testID} pointerEvents="none" accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { backgroundColor: paper, overflow: 'hidden' }]}>
      <Image accessible={false} source={world.artwork.journey as ImageProps['source']} contentFit="fill"
        testID={`${testID}.painting`}
        style={{
          position: 'absolute',
          left: hold(width / 2 - camera.x * scale, LAKE.width * scale, width),
          top: hold(height / 2 - camera.y * scale, LAKE.height * scale, height),
          width: LAKE.width * scale,
          height: LAKE.height * scale,
        }} />
      {allowed ? (
        <LivingLake width={width} height={height} live={enabled} eyesClosed={eyesClosed} />
      ) : null}
      {/* Words rest on the water: it darkens a little towards the feet. */}
      <LinearGradient colors={[`${paper}00`, `${paper}73`]} locations={[0.44, 1]} style={StyleSheet.absoluteFill} />
    </View>
  );
}
