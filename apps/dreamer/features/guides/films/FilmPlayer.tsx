import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fonts } from '@/shared/design/theme';
import { isTabletWindow } from '@/shared/design/layout';
import { TypeScale } from '@/shared/design/typeScale';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion/PressableScale';

import type { FilmCopy, FilmId } from './copy';
import { DreamComparison } from './DreamComparison';
import DreamScene from './DreamScene';
import { CUE_MS, useFilmPlayback } from './useFilmPlayback';

const NIGHT = '#060817';
const PAPER = '#FAF1E4';
const GOLD = '#EFD7B3';
const DOM = { style: { flex: 1, backgroundColor: NIGHT }, scrollEnabled: false };
const LOAD_TIMEOUT_MS = 15000;

// Wait for the native answer before deciding whether to start the first scene.
// React Native Web always reports a reader, even when there is none.
function useFilmScreenReader() {
  const [reader, setReader] = useState<boolean | null>(Platform.OS === 'web' ? false : null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let waiting = true;
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', enabled => {
      waiting = false;
      setReader(enabled);
    });
    void AccessibilityInfo.isScreenReaderEnabled().catch(() => true).then(enabled => {
      if (waiting) setReader(enabled);
    });
    return () => { waiting = false; subscription.remove(); };
  }, []);
  return reader;
}

function CueProgress({ label, cue, offsetMs, rolling }: { label: string; cue: number; offsetMs: number; rolling: boolean }) {
  const fraction = offsetMs / CUE_MS - cue;
  const fill = useSharedValue(fraction);
  useEffect(() => {
    fill.set(fraction);
    if (rolling) fill.set(withTiming(1, { duration: (1 - fraction) * CUE_MS, easing: Easing.linear }));
    return () => cancelAnimation(fill);
  }, [cue, fill, fraction, rolling]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.get() }] }));

  return (
    <View style={styles.timeline} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={styles.time}>{label} {cue + 1}/4</Text>
      <View style={styles.segments}>
        {[0, 1, 2, 3].map(index => (
          <View key={index} style={[styles.track, index < cue && styles.complete, index === cue && styles.current]}>
            {index === cue && <Animated.View style={[styles.fill, style]} />}
          </View>
        ))}
      </View>
      <Text style={styles.time}>0:24</Text>
    </View>
  );
}

type Props = { id: FilmId; copy: FilmCopy; nextDream: boolean; onClose: () => void; onAction: () => void };

export function FilmPlayer({ id, copy, nextDream, onClose, onAction }: Props) {
  const { title, cues: script } = copy.films[id];
  const cues = nextDream ? [...script.slice(0, 3), copy.nextDream] : script;
  const [scene, setScene] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [panel, setPanel] = useState<'film' | 'transcript' | 'compare'>('film');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const reader = useFilmScreenReader();
  const reduced = useReducedMotion() || reader === true;
  const ready = scene === 'ready' && reader !== null;
  const canCompare = id === 'patterns' && !nextDream;
  const comparing = panel === 'compare' && canCompare;
  const reading = panel !== 'film' || scene === 'failed';
  const backToFilm = reading && scene !== 'failed';
  const action = comparing ? copy.openJournal : nextDream ? copy.films.memory.action : copy.films[id].action;
  const { playing, ended, cue, offsetMs, toggle, seek, pause } = useFilmPlayback(ready, reduced);
  const last = cue === cues.length - 1;
  const onReady = useCallback(async () => {
    setScene(current => current === 'loading' ? 'ready' : current);
  }, []);
  const onFailure = useCallback(async () => { setScene('failed'); }, []);
  useEffect(() => {
    if (scene !== 'loading') return;
    const timeout = setTimeout(() => {
      setScene(current => current === 'loading' ? 'failed' : current);
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [scene]);

  const switchMode = (mode: typeof panel) => {
    pause();
    setPanel(mode);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  const actOnFilm = () => {
    if (canCompare && !comparing) {
      switchMode('compare');
    } else {
      pause();
      onAction();
    }
  };

  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const width = window.width - insets.left - insets.right;
  const height = window.height - insets.top - insets.bottom;
  const wide = width >= 660 && width > height && window.fontScale < 1.4;
  // A tablet has the room for a film larger than its controls.
  const tablet = isTabletWindow(window.width, window.height);
  const measure = Math.min(width, wide ? (tablet ? 1280 : 1080) : tablet ? 760 : 600);
  const sceneWidth = wide ? Math.min(measure * (tablet ? 0.6 : 0.48), Math.max(260, (height - 92) * 1.25)) : measure;
  // Keep the action and transcript within reach even under a two-line title.
  // Larger text still has the full scrollable layout, without truncating cues.
  const compact = !wide && height < 700;
  const sceneHeight = wide ? sceneWidth / 1.25 : compact
    ? Math.max(174, Math.min(sceneWidth, height - 364))
    : Math.min(sceneWidth * 1.04, Math.max(sceneWidth / 1.28, height - 426));

  return (
    <View style={[styles.page, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}
      accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <View style={[styles.header, compact && styles.shortHeader, { width: measure }]}>
        <Text accessibilityRole="header" style={[styles.title, compact && styles.smallerType]}>{comparing ? copy.films.patterns.action : title}</Text>
        <PressableScale accessibilityRole="button" accessibilityLabel={copy.close} testID="film.close"
          onPress={onClose} style={styles.close}>
          <IconSymbol name="xmark" color={PAPER} size={21} />
        </PressableScale>
      </View>
      <ScrollView ref={scroll} style={styles.scroll} removeClippedSubviews={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 12 }]}
        contentInsetAdjustmentBehavior="never">
        <View style={[styles.layout, wide && !reading && styles.wide, { width: measure }]}>
          {/* Preserve the WebGL context when switching to the transcript. */}
          {scene !== 'failed' && (
            <View style={[styles.stage, { width: sceneWidth, height: sceneHeight }, reading && styles.hidden]}
              pointerEvents={reading ? 'none' : 'auto'} accessible={false}
              accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <DreamScene film={id} playing={playing} offsetMs={offsetMs} onReady={onReady} onFailure={onFailure} dom={DOM} />
              <LinearGradient style={StyleSheet.absoluteFill} colors={[NIGHT, '#06081700', '#06081700', NIGHT]}
                locations={[0, 0.1, 0.84, 1]} />
              {/* Away from the window's edges, the film melts into the night on its sides too. */}
              {tablet && <LinearGradient style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                colors={[measure < width ? NIGHT : '#06081700', '#06081700', '#06081700', wide || measure < width ? NIGHT : '#06081700']}
                locations={[0, 0.1, 0.9, 1]} />}
              {ready && !reading && <Pressable testID="film.scene" style={StyleSheet.absoluteFill}
                accessible={false} focusable={false} onPress={toggle} />}
              {scene === 'loading' && (
                <View style={[StyleSheet.absoluteFill, styles.loading]}>
                  {!reduced && <ActivityIndicator color={GOLD} />}
                </View>
              )}
            </View>
          )}
          <View style={[styles.details, !reading && !compact && styles.controls, wide && !reading && styles.side]}>
            {comparing ? <DreamComparison prompt={copy.compare} /> : reading ? (
              <View style={styles.reading}>
                {scene === 'failed' && <Text accessibilityLiveRegion="polite" style={styles.notice}>{copy.still}</Text>}
                {cues.map((line, index) => (
                  <View key={index} style={styles.paragraph}>
                    <Text style={styles.number} accessibilityElementsHidden importantForAccessibility="no">0{index + 1}</Text>
                    <Text selectable style={styles.line}>{line}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <>
                <View style={[styles.caption, compact && styles.shortCaption]}>
                  <Text accessibilityLiveRegion="polite" style={[styles.subtitle, compact && styles.smallerType]}>{cues[cue]}</Text>
                </View>
                <CueProgress label={copy.scene} cue={cue} offsetMs={offsetMs} rolling={playing && !reduced} />
                <View style={[styles.transport, compact && styles.tight]}>
                  <PressableScale accessibilityRole="button" accessibilityLabel={copy.previous} testID="film.previous"
                    disabled={cue === 0} onPress={() => seek(cue - 1)} style={styles.step}>
                    <IconSymbol name="chevron.left" size={29} color={cue === 0 ? '#67677A' : PAPER} />
                  </PressableScale>
                  <PressableScale accessibilityRole="button" testID="film.toggle" disabled={!ready}
                    accessibilityLabel={ended ? copy.replay : playing ? copy.pause : copy.play}
                    onPress={toggle} style={[styles.play, compact && styles.shortPlay, !ready && styles.waiting]}>
                    <IconSymbol name={ended ? 'arrow.clockwise' : playing ? 'pause.fill' : 'play.fill'} color={NIGHT} size={29} />
                  </PressableScale>
                  <PressableScale accessibilityRole="button" accessibilityLabel={copy.next} testID="film.next"
                    disabled={last} onPress={() => seek(cue + 1)} style={styles.step}>
                    <IconSymbol name="chevron.right" size={29} color={last ? '#67677A' : PAPER} />
                  </PressableScale>
                </View>
              </>
            )}
            <PressableScale accessibilityRole="button" accessibilityLabel={action} testID="film.action"
              onPress={actOnFilm} hitSlop={0} style={[styles.action, compact && styles.shortAction]}>
              <Text style={styles.actionText}>{action}</Text>
              <IconSymbol name="arrow.right" color={NIGHT} size={21} />
            </PressableScale>
            {(scene !== 'failed' || comparing) && (
              <PressableScale accessibilityRole="button" testID="film.transcript"
                onPress={() => switchMode(backToFilm ? 'film' : 'transcript')}
                hitSlop={0} style={styles.mode}>
                <IconSymbol name={backToFilm ? 'play.fill' : 'book'} size={18} color={GOLD} />
                <Text style={styles.modeText}>{backToFilm ? copy.watch : copy.transcript}</Text>
              </PressableScale>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', backgroundColor: NIGHT },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, gap: 12 },
  title: { flex: 1, color: PAPER, fontFamily: Fonts.fraunces.semiBold, ...TypeScale.h2 },
  close: {
    width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#ffffff0C', borderColor: '#EFDBBE4A', borderWidth: 1,
  },
  scroll: { flex: 1, width: '100%' },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  layout: { alignItems: 'center' },
  wide: { flexDirection: 'row' },
  stage: { backgroundColor: NIGHT, overflow: 'hidden' },
  loading: { backgroundColor: NIGHT, justifyContent: 'center', alignItems: 'center' },
  hidden: { position: 'absolute', opacity: 0 },
  details: { alignSelf: 'center', width: '100%', maxWidth: 540, paddingHorizontal: 24 },
  controls: { minHeight: 334 },
  side: { flex: 1 },
  caption: { minHeight: 96, justifyContent: 'center', paddingVertical: 6 },
  subtitle: { color: PAPER, textAlign: 'center', fontFamily: Fonts.fraunces.regular, ...TypeScale.h2 },
  timeline: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  time: { fontFamily: Fonts.outfit.medium, color: '#D5CDCF', fontVariant: ['tabular-nums'], ...TypeScale.caption },
  segments: { flex: 1, flexDirection: 'row', gap: 5 },
  track: { height: 4, flex: 1, borderRadius: 2, overflow: 'hidden', backgroundColor: '#3D3C4F' },
  current: { backgroundColor: '#8E7C69' },
  complete: { backgroundColor: GOLD },
  fill: { flex: 1, backgroundColor: GOLD, transformOrigin: 'left center' },
  transport: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20, paddingVertical: 12 },
  step: { height: 50, width: 50, justifyContent: 'center', alignItems: 'center' },
  play: { width: 64, height: 64, borderRadius: 32, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center' },
  waiting: { opacity: 0.5 },
  reading: { gap: 22, paddingVertical: 22 },
  notice: { fontFamily: Fonts.outfit.regular, color: GOLD, ...TypeScale.body },
  paragraph: { flexDirection: 'row', gap: 16 },
  number: { color: GOLD, fontFamily: Fonts.outfit.medium, ...TypeScale.bodySm, paddingTop: 3 },
  line: { flex: 1, color: PAPER, fontFamily: Fonts.fraunces.regular, ...TypeScale.h3 },
  action: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginVertical: 8,
    minHeight: 54, paddingHorizontal: 20, paddingVertical: 14, borderRadius: 27, backgroundColor: GOLD,
  },
  actionText: { flexShrink: 1, color: NIGHT, fontFamily: Fonts.outfit.medium, ...TypeScale.body, textAlign: 'center' },
  mode: { minHeight: 48, flexDirection: 'row', justifyContent: 'center', gap: 9, alignItems: 'center', paddingVertical: 8 },
  shortHeader: { paddingVertical: 7, paddingHorizontal: 16 },
  smallerType: { ...TypeScale.h3 },
  shortCaption: { minHeight: 78, paddingVertical: 3 },
  tight: { paddingVertical: 3 },
  shortPlay: { width: 50, height: 50 },
  shortAction: { minHeight: 48, paddingVertical: 10, marginVertical: 4 },
  modeText: { flexShrink: 1, color: GOLD, textAlign: 'center', fontFamily: Fonts.outfit.medium, ...TypeScale.body },
});
