import { useVideoPlayer, VideoView } from 'expo-video';
import { useIsFocused } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useSettings } from '@/context/SettingsContext';

const SOURCES = {
  welcome: require('@/assets/video/welcome.mp4'),
  player: require('@/assets/video/player.mp4'),
  breathe: require('@/assets/video/breathe.mp4'),
  sleep: require('@/assets/video/sleep.mp4'),
} as const;

export type VideoBackgroundName = keyof typeof SOURCES | 'home';

type Props = {
  name: VideoBackgroundName;
  /** Dimmed further on screens that carry a lot of text. */
  opacity?: number;
};

/** Only decorative layers share this switch. Never pause the breath engine. */
export function useBackgroundMotion() {
  const reducedMotion = useReducedMotion();
  const { videoBackgrounds, loaded } = useSettings();
  const isFocused = useIsFocused();
  const [appState, setAppState] = useState(() => AppState.currentState);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState);
    return () => subscription?.remove();
  }, []);

  const allowed = loaded && videoBackgrounds && !reducedMotion;
  return {
    isFocused,
    /** The listener accepts moving backgrounds; a covered screen still keeps its last image. */
    allowed,
    enabled: allowed && isFocused && appState === 'active',
  };
}

export function VideoBackground(props: Props) {
  const { enabled } = useBackgroundMotion();
  return enabled ? <ForegroundVideo {...props} /> : null;
}

/** Mounted only on an active screen with backgrounds enabled. */
export function ForegroundVideo({ name, opacity = 0.13 }: Props) {
  // The shared reduced-motion hook starts false while its initial OS query
  // resolves. Wait for confirmation before allocating a native decoder.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (active && !reduced) setReady(true);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  return ready ? <SilentLoop key={name} name={name} opacity={opacity} /> : null;
}

function SilentLoop({ name, opacity }: Props) {
  const player = useVideoPlayer(SOURCES[name === 'home' ? 'welcome' : name], (instance) => {
    instance.muted = true;
    instance.audioMixingMode = 'mixWithOthers';
    instance.keepScreenOnWhilePlaying = false;
    instance.staysActiveInBackground = false;
    instance.showNowPlayingNotification = false;
    instance.loop = true;
  });

  useEffect(() => {
    player.play();
    // useVideoPlayer releases the shared object after effect cleanup.
    return () => player.pause();
  }, [player]);

  return (
    <View
      testID={`background.video.${name}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { opacity, pointerEvents: 'none' }]}>
      <VideoView
        player={player}
        // Explicit dimensions: absoluteFill alone leaves the web <video> at its
        // intrinsic 300×150.
        style={{ width: '100%', height: '100%' }}
        contentFit="cover"
        surfaceType="textureView"
        playsInline
        allowsVideoFrameAnalysis={false}
        allowsPictureInPicture={false}
        nativeControls={false}
      />
    </View>
  );
}
