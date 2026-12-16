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
      {FILMS.map(({ id, poster }) => (
        <PressableScale key={id} accessibilityRole="button" testID={`film.open.${id}`}
          accessibilityLabel={`${copy.play} · ${copy.films[id].title} · 0:24`}
          onPress={() => select(id)} style={styles.row}>
          <Image source={poster} contentFit="cover" style={styles.poster} accessible={false} />
          <View style={styles.info}>
            <Text style={[styles.title, { color: palette.text.primary }]}>{copy.films[id].title}</Text>
            <Text style={[styles.length, { color: palette.text.secondary }]}>0:24</Text>
          </View>
          <View accessible={false} style={[styles.play, { borderColor: palette.surface.border, backgroundColor: palette.surface.soft }]}>
            <IconSymbol name="play.fill" color={palette.accent.text} size={16} />
          </View>
        </PressableScale>
      ))}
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
  // Only the native reader needs the count. The animation never sees journal data.
  const { loaded, dreams } = useDreamsData();
  const recording = film.id === 'patterns' && (!loaded || dreams.length < 2);
  return <FilmPlayer id={film.id} copy={getFilmCopy(language)} nextDream={recording} onClose={close}
    onAction={() => { close(); router.push(recording ? '/recording' : film.href); }} />;
}

const styles = StyleSheet.create({
  section: { gap: 12, marginVertical: 8 },
  heading: { fontFamily: Fonts.outfit.bold, ...TypeScale.caption, letterSpacing: 1.4, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 76 },
  poster: { width: '31%', maxWidth: 140, aspectRatio: 1.45, borderRadius: 13, backgroundColor: '#060817' },
  info: { flex: 1, gap: 4 },
  title: { fontFamily: Fonts.fraunces.semiBold, ...TypeScale.body },
  length: { fontFamily: Fonts.outfit.regular, ...TypeScale.caption, fontVariant: ['tabular-nums'] },
  play: { borderWidth: 1, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingLeft: 2 },
});
