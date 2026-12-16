import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';

import type { DreamGuideLanguage } from '@/apps/dreamer/features/guides/types';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { TypeScale } from '@/shared/design/typeScale';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';

import { getFilmCopy, type FilmId } from './copy';
import { FilmPlayer } from './FilmPlayer';

// Still frames from the three local scenes. No graphics context in the list.
const FILMS = [
  { id: 'memory', poster: require('@/assets/images/dreamer/films/memory.webp'), href: '/recording' },
  { id: 'meaning', poster: require('@/assets/images/dreamer/films/meaning.webp'), href: '/dream-guide/water-dream-symbols' },
  { id: 'patterns', poster: require('@/assets/images/dreamer/films/patterns.webp'), href: '/journal' },
] as const;

export function DreamFilms({ language }: { language: DreamGuideLanguage }) {
  const { colors, mode } = useTheme();
  const palette = getNoctaliaDesignTokens(colors, mode);
  const copy = getFilmCopy(language);
  const [selected, select] = useState<FilmId | null>(null);
  const active = FILMS.find(film => film.id === selected);
  const close = () => select(null);

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.accent.text }]}>{copy.section}</Text>
      {FILMS.map(({ id, poster }) => {
        const { question, title } = copy.films[id];
        return (
          <PressableScale key={id} accessibilityRole="button" testID={`film.open.${id}`}
            accessibilityLabel={`${copy.play} · ${question} · ${title} · 0:24`}
            onPress={() => select(id)} hitSlop={0} style={styles.row}>
            <View style={styles.poster} accessible={false}>
              <Image source={poster} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} />
              <View style={styles.play}><IconSymbol name="play.fill" color="#FAF1E4" size={16} /></View>
              <Text style={styles.length} maxFontSizeMultiplier={1.4}>0:24</Text>
            </View>
            <View style={styles.info}>
              <Text style={[styles.title, { color: palette.text.primary }]}>{question}</Text>
              <Text style={[styles.story, { color: palette.text.secondary }]}>{title}</Text>
            </View>
          </PressableScale>
        );
      })}
      {active && (
        <Modal visible animationType="none" presentationStyle="fullScreen" statusBarTranslucent
          navigationBarTranslucent onRequestClose={close}>
          <SelectedFilm key={active.id} film={active} language={language} close={close} />
        </Modal>
      )}
    </View>
  );
}

function SelectedFilm({ film, language, close }: {
  film: typeof FILMS[number]; language: DreamGuideLanguage; close: () => void;
}) {
  // Only the native reader sees the journal. Nothing private enters the animation or the URL.
  const { loaded, dreams } = useDreamsData();
  const recording = film.id === 'patterns' && (!loaded || dreams.length < 2);
  return <FilmPlayer id={film.id} copy={getFilmCopy(language)} nextDream={recording} onClose={close}
    onAction={() => {
      close();
      if (film.id === 'memory' || recording) {
        router.push({ pathname: '/recording', params: { film: film.id, mode: 'text', intent: 'fresh' } });
      } else {
        router.push(film.href);
      }
    }} />;
}

const styles = StyleSheet.create({
  section: { gap: 12, marginVertical: 8 },
  heading: { fontFamily: Fonts.outfit.bold, ...TypeScale.caption, letterSpacing: 1.4, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 76 },
  poster: {
    width: '32%', maxWidth: 140, aspectRatio: 1.32, minHeight: 76, borderRadius: 13, overflow: 'hidden',
    backgroundColor: '#060817', alignItems: 'center', justifyContent: 'center',
  },
  info: { flex: 1, gap: 4 },
  title: { fontFamily: Fonts.fraunces.semiBold, ...TypeScale.body },
  story: { fontFamily: Fonts.outfit.regular, ...TypeScale.bodySm },
  length: {
    position: 'absolute', right: 5, bottom: 4, paddingHorizontal: 5, borderRadius: 5,
    backgroundColor: '#060817CC', color: '#FAF1E4', fontFamily: Fonts.outfit.medium, ...TypeScale.caption,
    fontVariant: ['tabular-nums'],
  },
  play: {
    width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', paddingLeft: 2,
    backgroundColor: '#060817A8', borderWidth: 1, borderColor: '#FAF1E477',
  },
});
