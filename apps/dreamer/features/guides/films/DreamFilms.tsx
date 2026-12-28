import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Modal, Platform, StatusBar, StyleSheet, Text, View } from 'react-native';

import type { DreamGuideLanguage, PracticalDreamGuideId } from '@/apps/dreamer/features/guides/types';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { TABLET_BREAKPOINT } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { TypeScale } from '@/shared/design/typeScale';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';

import { dreamFilmsAvailable } from './availability';
import { getFilmCopy, type FilmId } from './copy';
import { FilmPlayer } from './FilmPlayer';

export const GUIDE_FILMS = {
  'understand-dreams': 'exam',
  'remember-dreams': 'memory',
  'dream-journal': 'patterns',
  'lucid-dreaming': 'awakening',
} as const satisfies Record<PracticalDreamGuideId, FilmId>;

// The article uses a still. Only an explicit press creates a graphics context.
const POSTERS = {
  memory: require('@/assets/images/dreamer/films/memory.webp'),
  meaning: require('@/assets/images/dreamer/films/meaning.webp'),
  patterns: require('@/assets/images/dreamer/films/patterns.webp'),
  exam: require('@/assets/images/dreamer/films/exam.webp'),
  awakening: require('@/assets/images/dreamer/films/awakening.webp'),
};

type Props = { id: FilmId; language: DreamGuideLanguage };

export function DreamFilm({ id, language }: Props) {
  const { colors, mode } = useTheme();
  const palette = getNoctaliaDesignTokens(colors, mode);
  const copy = getFilmCopy(language);
  // At a tablet's width, a phone's height would leave only a strip of the picture.
  const wide = useContentWindow().width >= TABLET_BREAKPOINT;
  const [presentation, setPresentation] = useState<'closed' | 'opening' | 'shown'>('closed');
  const preparingAndroid = Platform.OS === 'android' && presentation === 'opening';
  // Android copies the Activity's icon style when it creates the dialog. The
  // keyboard controller only updates that Activity. Commit the bar first and
  // let React Native flush its style before presenting the player.
  useEffect(() => {
    if (!preparingAndroid) return;
    const frame = requestAnimationFrame(() => setPresentation(current => current === 'opening' ? 'shown' : current));
    return () => cancelAnimationFrame(frame);
  }, [preparingAndroid]);

  if (!dreamFilmsAvailable()) return null;
  const { question, title } = copy.films[id];
  const close = () => setPresentation('closed');

  return (
    <View style={id === 'meaning' ? styles.symbol : undefined}>
      <PressableScale accessibilityRole="button" testID={`film.open.${id}`}
        accessibilityLabel={`${copy.play} · ${question} · ${title} · 0:24`}
        onPress={() => setPresentation('opening')} hitSlop={0} style={styles.card}>
        <Text style={[styles.question, { color: palette.text.secondary }]}>{question}</Text>
        <View style={[styles.poster, wide && styles.widePoster, { borderColor: palette.surface.border }]}>
          <Image source={POSTERS[id]} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} />
          <LinearGradient colors={['#06081700', '#06081712', '#060817F5']} locations={[0, 0.42, 1]}
            style={StyleSheet.absoluteFill} />
          <View style={[styles.play, wide && styles.widePlay]}><IconSymbol name="play.fill" color="#FAF1E4" size={20} /></View>
          <View style={styles.caption}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.length} maxFontSizeMultiplier={1.4}>0:24</Text>
          </View>
        </View>
      </PressableScale>
      {Platform.OS === 'android' && presentation !== 'closed' && <StatusBar barStyle="light-content" />}
      {presentation !== 'closed' && !preparingAndroid && (
        <Modal visible animationType="none" presentationStyle="fullScreen" statusBarTranslucent
          navigationBarTranslucent onRequestClose={close}
          onShow={() => setPresentation(current => current === 'opening' ? 'shown' : current)}>
          {/* On iOS the modal captures the presenting screen's status bar before onShow.
              Change it afterwards so a light guide cannot leave dark icons on the film. */}
          {Platform.OS === 'ios' && presentation === 'shown' && <StatusBar barStyle="light-content" />}
          <SelectedFilm key={id} id={id} language={language} close={close} />
        </Modal>
      )}
    </View>
  );
}

function SelectedFilm({ id, language, close }: Props & { close: () => void }) {
  // Only the native reader sees the journal. Nothing private enters the animation or the URL.
  const { loaded, dreams } = useDreamsData();
  const recording = id === 'patterns' && (!loaded || dreams.length < 2);
  return <FilmPlayer id={id} copy={getFilmCopy(language)} nextDream={recording} onClose={close}
    onAction={() => {
      close();
      if (id === 'memory' || recording) {
        router.push({ pathname: '/recording', params: { film: id, mode: 'text', intent: 'fresh' } });
      } else if (id === 'patterns') {
        router.push('/journal');
      } else if (id === 'meaning') {
        router.push('/dream-guide/water-dream-symbols');
      }
      // The classroom and false awakening are explained right below the film.
    }} />;
}

const styles = StyleSheet.create({
  symbol: { marginTop: 28 },
  card: { gap: 12 },
  question: { fontFamily: Fonts.outfit.regular, ...TypeScale.body, lineHeight: 26 },
  poster: {
    borderRadius: 20, borderWidth: 1, overflow: 'hidden', backgroundColor: '#060817',
    paddingHorizontal: 16, paddingBottom: 14,
  },
  play: {
    alignSelf: 'center', marginTop: 78, marginBottom: 30, width: 50, height: 50,
    borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingLeft: 3,
    backgroundColor: '#06081799', borderWidth: 1, borderColor: '#FAF1E4AA',
  },
  widePoster: { aspectRatio: 16 / 9, justifyContent: 'flex-end' },
  widePlay: {
    position: 'absolute', top: '50%', left: '50%', marginTop: -32, marginLeft: -32, marginBottom: 0,
    width: 64, height: 64, borderRadius: 32,
  },
  caption: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontFamily: Fonts.fraunces.semiBold, ...TypeScale.h3, color: '#FFF7EC' },
  length: { color: '#FAF1E4', fontFamily: Fonts.outfit.medium, ...TypeScale.caption, fontVariant: ['tabular-nums'] },
});
