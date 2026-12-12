import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { lucidArtworkFade } from '@/apps/lucid/core/ui/artworkFade';
import type { LucidLocale } from '@/apps/lucid/core/lib/content';
import { LucidIcon, LucidPress, LucidRadius, LucidScene, LucidSpace, LucidType } from '@/apps/lucid/core/theme';
import { LucidButton, LucidScreen } from '@/apps/lucid/core/ui/LucidUI';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { ThemeModeScope } from '@/shared/design/ThemeContext';
import { DURATION } from '@/shared/ui/motion/motion';

const COPY = {
  en: {
    first: 'First time', cue: 'Your first clue', title: 'What if you’re dreaming?',
    prompt: 'Tap the detail that looks out of place in this sky.',
    left: 'Moon on the left', right: 'Moon on the right', reveal: 'Reveal the detail', skip: 'Skip introduction',
    found: 'A habit to practise', insight: 'Try this in a dream',
    explanation: 'Two moons in the sky. When something surprises you, ask yourself if you’re dreaming.',
    next: 'Choose my intention', replay: 'See the scene again',
  },
  fr: {
    first: 'Première fois', cue: 'Votre premier repère', title: 'Et si vous rêviez ?',
    prompt: 'Touchez le détail qui n’a pas sa place dans ce ciel.',
    left: 'Lune de gauche', right: 'Lune de droite', reveal: 'Révéler le détail', skip: 'Passer l’introduction',
    found: 'Un réflexe à garder', insight: 'Voilà le geste à retrouver en rêve',
    explanation: 'Deux lunes dans le ciel. Quand un détail vous étonne, demandez-vous si vous rêvez.',
    next: 'Choisir mon intention', replay: 'Revoir la scène',
  },
  es: {
    first: 'Primera vez', cue: 'Tu primera pista', title: '¿Y si estás soñando?',
    prompt: 'Toca el detalle que no encaja en este cielo.',
    left: 'Luna de la izquierda', right: 'Luna de la derecha', reveal: 'Revelar el detalle', skip: 'Saltar la introducción',
    found: 'Un hábito para recordar', insight: 'Prueba este gesto en un sueño',
    explanation: 'Dos lunas en el cielo. Cuando algo te sorprenda, pregúntate si estás soñando.',
    next: 'Elegir mi intención', replay: 'Volver a ver la escena',
  },
  de: {
    first: 'Zum ersten Mal', cue: 'Dein erster Hinweis', title: 'Was, wenn du träumst?',
    prompt: 'Tippe auf das Detail, das an diesem Himmel ungewöhnlich ist.',
    left: 'Mond links', right: 'Mond rechts', reveal: 'Detail zeigen', skip: 'Einführung überspringen',
    found: 'Zum Einprägen', insight: 'Probiere es im Traum aus',
    explanation: 'Zwei Monde am Himmel. Wenn dich etwas überrascht, frage dich, ob du träumst.',
    next: 'Meine Absicht wählen', replay: 'Szene erneut ansehen',
  },
  it: {
    first: 'Prima volta', cue: 'Il tuo primo indizio', title: 'E se stessi sognando?',
    prompt: 'Tocca il dettaglio fuori posto in questo cielo.',
    left: 'Luna a sinistra', right: 'Luna a destra', reveal: 'Mostra il dettaglio', skip: 'Salta l’introduzione',
    found: 'Un gesto da ricordare', insight: 'Prova questo gesto in sogno',
    explanation: 'Due lune nel cielo. Quando qualcosa ti sorprende, chiediti se stai sognando.',
    next: 'Scegli la mia intenzione', replay: 'Rivedi la scena',
  },
} as const;

const night = getNoctaliaPalette('dark');
const sky = require('@/assets/images/lucid/onboarding/onboarding-step-1-reference.webp');
const moon = require('@/assets/images/lucid/onboarding/experience-moon.webp');

export function LucidOnboardingIntro({
  locale,
  onContinue,
  reduceMotion,
}: {
  locale: LucidLocale;
  onContinue: () => void;
  reduceMotion: boolean;
}) {
  const copy = COPY[locale];
  const [revealed, setRevealed] = useState(false);
  const systemReduced = useReducedMotion();
  const { top, bottom } = useSafeAreaInsets();
  const { width, height, fontScale } = useContentWindow();
  // The left moon is painted at (21%, 31%) of the top square. Keep the
  // painting and both hit targets in that same frame, even on a wide screen.
  const compact = (height - top - bottom) / fontScale < 730;
  const side = Math.min(width, Math.max(280, Math.min(510, height * 0.49)));
  const moonSize = Math.max(48, side * 0.18);
  const headerTop = Math.max(top, LucidSpace.lg) + LucidSpace.md;
  const skyTop = Math.max(0, headerTop + LucidType.h2[1] * fontScale + LucidSpace.xs - side * 0.21);
  const reveal = () => setRevealed(true);

  return (
    <ThemeModeScope mode="dark">
      <LucidScreen
        testID="lucid-onboarding-intro"
        colorMode="dark"
        darkTop={height}
        contentStyle={compact ? styles.smallScreen : styles.screen}
        footer={
          <View style={styles.actions}>
            <LucidButton
              testID={revealed ? 'lucid-intro-continue' : 'lucid-intro-reveal'}
              label={revealed ? copy.next : copy.reveal}
              icon="arrow-forward"
              onPress={revealed ? onContinue : reveal}
            />
            <Pressable
              accessibilityRole="button"
              onPress={revealed ? () => setRevealed(false) : onContinue}
              testID={revealed ? 'lucid-intro-replay' : 'lucid-intro-skip'}
              style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
            >
              <Text style={styles.skipText}>{revealed ? copy.replay : copy.skip}</Text>
            </Pressable>
          </View>
        }
      >
        <View style={[styles.scene, { width: side, height: compact ? side * 0.74 : side, marginTop: skyTop }]}>
          <View pointerEvents="none" style={styles.painting}>
            <Image source={sky} accessible={false} style={{ width: side, height: side * 1870 / 841 }} />
            <LinearGradient
              {...lucidArtworkFade(night.background, 'scene')}
              style={StyleSheet.absoluteFill}
            />
            {width > side ? (
              <LinearGradient
                colors={[
                  night.background, night.background + 'CF', night.background + '38', night.backgroundArtwork.transparent,
                  night.backgroundArtwork.transparent, night.background + '38', night.background + 'CF', night.background,
                ]}
                locations={[0, 0.04, 0.12, 0.19, 0.81, 0.88, 0.96, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
          </View>
          <View pointerEvents="none" style={[styles.brand, { top: headerTop - skyTop }]}>
            <Ionicons color={LucidScene.accent} name="sparkles-outline" size={LucidIcon.lg} />
            <Text style={styles.name}>Lucid</Text>
            <Text style={styles.first}>{copy.first}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.left}
            disabled={revealed}
            accessible={!revealed}
            onPress={reveal}
            testID="lucid-intro-moon-left"
            style={({ pressed }) => [styles.moon, { top: side * 0.215, left: '12%', width: moonSize, height: moonSize }, (revealed || pressed) && styles.ring]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.right}
            disabled={revealed}
            accessible={!revealed}
            onPress={reveal}
            testID="lucid-intro-moon-right"
            style={({ pressed }) => [styles.moon, { top: side * 0.27, left: '38%', width: moonSize, height: moonSize }, pressed && styles.ring]}
          >
            <Animated.View style={{
              opacity: revealed ? 0 : 1,
              transitionProperty: 'opacity',
              transitionDuration: reduceMotion || systemReduced ? 0 : DURATION.slow,
            }}>
              <Image accessible={false} source={moon} style={{ width: moonSize, height: moonSize }} />
            </Animated.View>
          </Pressable>
        </View>
        <View style={[styles.copy, compact && styles.smallCopy]} accessibilityLiveRegion="polite">
          <View style={styles.cue}>
            <View style={styles.line} />
            <Text style={styles.eyebrow}>{revealed ? copy.found : copy.cue}</Text>
            <View style={styles.line} />
          </View>
          <Text accessibilityRole="header" style={[styles.title, compact && styles.smallTitle]}>{revealed ? copy.insight : copy.title}</Text>
          <Text style={[styles.body, compact && styles.smallBody]}>{revealed ? copy.explanation : copy.prompt}</Text>
        </View>
      </LucidScreen>
    </ThemeModeScope>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: 0, paddingHorizontal: 0, paddingBottom: LucidSpace.md, gap: LucidSpace.xl },
  smallScreen: { paddingTop: 0, paddingHorizontal: 0, paddingBottom: LucidSpace.sm, gap: LucidSpace.sm },
  smallCopy: { paddingTop: 0, gap: LucidSpace.sm },
  smallTitle: { fontSize: LucidType.h1[0], lineHeight: LucidType.h1[1] },
  smallBody: { fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1], paddingHorizontal: 0 },
  scene: { alignSelf: 'center' },
  painting: { position: 'absolute', top: 0, width: '100%', height: '146%', overflow: 'hidden' },
  brand: { position: 'absolute', left: LucidSpace.xl, right: LucidSpace.xl, flexDirection: 'row', alignItems: 'center', gap: LucidSpace.sm },
  name: { color: LucidScene.text, fontFamily: 'Fraunces_500Medium', fontSize: LucidType.h2[0], lineHeight: LucidType.h2[1] },
  first: { flex: 1, textAlign: 'right', color: LucidScene.text, fontFamily: 'Outfit_500Medium', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] },
  moon: { position: 'absolute', borderRadius: LucidRadius.full },
  ring: { borderWidth: 1, borderColor: LucidScene.accent },
  copy: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: LucidSpace.lg, paddingHorizontal: LucidSpace.xl, paddingTop: LucidSpace.lg },
  cue: { flexDirection: 'row', gap: LucidSpace.md, alignItems: 'center', justifyContent: 'center' },
  line: { height: 1, width: 28, opacity: 0.6, backgroundColor: LucidScene.accent },
  eyebrow: { flexShrink: 1, color: LucidScene.accent, fontFamily: 'Outfit_700Bold', fontSize: LucidType.overline[0], lineHeight: LucidType.overline[1], letterSpacing: 1.5, textTransform: 'uppercase', textAlign: 'center' },
  title: { color: LucidScene.text, fontFamily: 'Fraunces_500Medium', fontSize: LucidType.display[0], lineHeight: LucidType.display[1], letterSpacing: -0.8, textAlign: 'center' },
  body: { color: LucidScene.text, fontFamily: 'Outfit_400Regular', fontSize: LucidType.body[0], lineHeight: LucidType.body[1], textAlign: 'center', paddingHorizontal: LucidSpace.xl },
  actions: { maxWidth: 476, width: '100%', alignSelf: 'center', gap: LucidSpace.xs },
  skip: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  skipText: { color: LucidScene.textSecondary, fontFamily: 'Outfit_500Medium', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1], textAlign: 'center' },
  pressed: { opacity: LucidPress.opacity },
});
