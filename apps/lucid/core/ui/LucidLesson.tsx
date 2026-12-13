import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { LucidArtworkEdge, lucidArtworkDepth } from '@/apps/lucid/core/ui/LucidArtworkEdge';
import { lucidArtworkShade } from '@/apps/lucid/core/ui/artworkFade';
import type { LucidProgramContent, LucidProgramSession, LucidTrainerContent } from '@/apps/lucid/core/lib/content';
import type { getLucidDaytimePreparation } from '@/apps/lucid/core/lib/content/daytimePreparation';
import { getLucidPalette, LucidIcon, LucidRadius, LucidScene, LucidSpace, LucidType } from '@/apps/lucid/core/theme';
import { LucidButton, LucidIconAction, LucidScreen } from '@/apps/lucid/core/ui/LucidUI';
import { useTheme } from '@/shared/design/ThemeContext';
import { PressableScale } from '@/shared/ui/motion';

const COPY = {
  en: { lesson: 'Lesson', next: 'I did this step', back: 'Previous step', complete: 'Complete lesson', reflection: 'After practice', ritual: 'Free ritual', resume: 'Resume ritual', senses: ['Sight', 'Sound', 'Body'] },
  fr: { lesson: 'Séance', next: 'J’ai fait cette étape', back: 'Étape précédente', complete: 'Terminer la séance', reflection: 'Après la pratique', ritual: 'Rituel libre', resume: 'Reprendre le rituel', senses: ['Vue', 'Ouïe', 'Corps'] },
  de: { lesson: 'Einheit', next: 'Schritt erledigt', back: 'Vorheriger Schritt', complete: 'Einheit abschließen', reflection: 'Nach der Übung', ritual: 'Freies Ritual', resume: 'Ritual fortsetzen', senses: ['Sehen', 'Hören', 'Körper'] },
  es: { lesson: 'Sesión', next: 'He hecho este paso', back: 'Paso anterior', complete: 'Completar sesión', reflection: 'Después de la práctica', ritual: 'Ritual libre', resume: 'Retomar el ritual', senses: ['Vista', 'Oído', 'Cuerpo'] },
  it: { lesson: 'Sessione', next: 'Ho fatto questo passo', back: 'Passaggio precedente', complete: 'Completa sessione', reflection: 'Dopo la pratica', ritual: 'Rituale libero', resume: 'Riprendi il rituale', senses: ['Vista', 'Udito', 'Corpo'] },
} as const;

// Only the rapid cycle devotes one step to each sense. Other lessons have
// their own order, including planning and reflection rather than a cycle.
const ICONS: Readonly<Record<string, readonly React.ComponentProps<typeof Ionicons>['name'][]>> = {
  'mild-01': ['book-outline', 'create-outline', 'repeat-outline'],
  'mild-02': ['book-outline', 'shapes-outline', 'eye-outline'],
  'mild-03': ['key-outline', 'pause-outline', 'checkmark-outline'],
  'mild-04': ['images-outline', 'eye-outline', 'leaf-outline'],
  'mild-05': ['journal-outline', 'images-outline', 'moon-outline'],
  'mild-06': ['time-outline', 'images-outline', 'moon-outline'],
  'mild-07': ['stats-chart-outline', 'options-outline', 'calendar-outline'],
  'ssild-01': ['body-outline', 'eye-outline', 'ear-outline'],
  'ssild-02': ['eye-outline', 'ear-outline', 'body-outline'],
  'ssild-03': ['eye-outline', 'ear-outline', 'repeat-outline'],
  'ssild-04': ['flash-outline', 'sync-outline', 'body-outline'],
  'ssild-05': ['bed-outline', 'sync-outline', 'moon-outline'],
  'ssild-06': ['time-outline', 'sync-outline', 'moon-outline'],
  'ssild-07': ['stats-chart-outline', 'options-outline', 'calendar-outline'],
  'wbtb-05': ['bed-outline', 'time-outline', 'moon-outline'],
  'day-mild-06': ['images-outline', 'chatbubble-outline', 'sunny-outline'],
  'day-ssild-06': ['eye-outline', 'ear-outline', 'body-outline'],
  'day-wbtb-05': ['bed-outline', 'body-outline', 'chatbubble-outline'],
};

type Props = {
  content: LucidTrainerContent;
  program: LucidProgramContent;
  session: LucidProgramSession;
  art: number;
  stepLabel: string;
  ritual?: { minutes: number; canResume: boolean; open: () => void };
  preparation: ReturnType<typeof getLucidDaytimePreparation>;
  canPracticeOnAwakening: boolean;
  noAlarm: string;
  onComplete: (phase?: 'day' | 'night') => Promise<void>;
  onClose: () => void;
  cue?: React.ReactNode;
};

export function LucidLesson({
  content, program, session: original, art, stepLabel, ritual, preparation, canPracticeOnAwakening,
  noAlarm, onComplete, onClose, cue,
}: Props) {
  const { mode, colors } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 720 || fontScale > 1.15;
  const sceneHeight = compact ? 120 : Math.min(height * 0.31, 300);
  const [awake, setAwake] = useState(false);
  const daytime = !!preparation && !(canPracticeOnAwakening && awake);
  const session = daytime && preparation ? preparation.session : original;
  const iconKey = daytime ? `day-${session.id}` : session.id;
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const busy = useRef(false);
  const copy = COPY[content.locale];
  const count = session.steps.length;
  const finished = index === count;
  const progress = finished ? copy.reflection : `${stepLabel} ${index + 1} / ${count}`;
  const secondaryLabel = index === 0 && ritual ? `${ritual.canResume ? copy.resume : copy.ritual} · ${ritual.minutes} min` : copy.back;
  const advance = async () => {
    if (busy.current) return;
    if (!finished) {
      setIndex(index + 1);
      return;
    }
    busy.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      await onComplete(preparation ? (daytime ? 'day' : 'night') : undefined);
    } catch {
      setSaveError(true);
      setSaving(false);
      busy.current = false;
    }
  };

  return (
    <LucidScreen
      key={`${iconKey}:${index}`}
      testID="lucid-session"
      contentStyle={styles.content}
      darkTop={lucidArtworkDepth(sceneHeight)}
      bottomInset={0}
      footer={
        <View style={styles.footer}>
          {saveError ? <Text accessibilityLiveRegion="assertive" style={[styles.body, { color: palette.danger }]}>{content.chrome.common.error}</Text> : null}
          <LucidButton
            label={finished ? copy.complete : copy.next}
            icon={finished ? 'checkmark-circle' : 'arrow-forward'}
            loading={saving}
            onPress={() => void advance()}
            testID={finished ? 'lucid-session-complete' : 'lucid-lesson-next'}
          />
          {index > 0 || ritual ? <PressableScale
            accessibilityLabel={secondaryLabel}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving }}
            disabled={saving}
            onPress={index === 0 ? ritual?.open : () => setIndex(index - 1)}
            testID={index === 0 ? 'lucid-ritual-open' : 'lucid-lesson-previous'}
            style={styles.secondary}
          >
            <Ionicons name={index === 0 ? 'moon-outline' : 'arrow-back'} size={LucidIcon.sm} color={palette.textSecondary} />
            <Text style={[styles.secondaryLabel, { color: palette.textSecondary }]}>
              {secondaryLabel}
            </Text>
          </PressableScale> : null}
        </View>
      }
    >
      <View style={[styles.hero, { minHeight: sceneHeight }]}>
        <Image
          accessible={false}
          contentFit="cover"
          contentPosition={width >= 600 && !compact ? { top: '16%' } : 'top center'}
          source={art}
          style={StyleSheet.absoluteFill}
          testID="lucid-session-art"
        />
        <LinearGradient
          {...lucidArtworkShade}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
        <LucidArtworkEdge ground={palette.background} placement="scene" />
        <View style={styles.top}>
          <Text style={[styles.label, styles.meta, styles.onArtwork]}>
            {`${program.title} · ${copy.lesson} ${session.session} / ${program.sessions.length}`}
          </Text>
          <Text style={[styles.label, styles.onArtwork]}>{session.durationMinutes} min</Text>
          <LucidIconAction label={content.chrome.common.cancel} icon="close" onPress={onClose} />
        </View>
      </View>
      <View style={[styles.copy, { gap: compact ? LucidSpace.sm : LucidSpace.md }]}>
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{session.title}</Text>
        {index === 0 && !compact ? <Text style={[styles.body, { color: palette.textSecondary }]}>{session.objective}</Text> : null}
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={progress}
          accessibilityValue={{ min: 0, max: count, now: index }}
          style={styles.rail}
        >
          {session.steps.map((_, i) => {
            const active = i === index;
            const tone = active ? palette.accent : i < index ? palette.success : palette.textSecondary;
            return (
              <View key={i} style={styles.node}>
                {i > 0 ? <View style={[styles.line, styles.left, { backgroundColor: i <= index ? palette.success : palette.borderInteractive }]} /> : null}
                {i + 1 < count ? <View style={[styles.line, styles.right, { backgroundColor: i < index ? palette.success : palette.borderInteractive }]} /> : null}
                <View style={[styles.icon, { borderColor: tone, backgroundColor: active ? palette.accentSoft : palette.surface }]}>
                  <Ionicons name={i < index ? 'checkmark' : ICONS[iconKey]?.[i] ?? 'ellipse-outline'} color={tone} size={LucidIcon.lg} />
                </View>
                {session.id === 'ssild-02' || iconKey === 'day-ssild-06' ? <Text style={[styles.caption, { color: tone }]}>{copy.senses[i]}</Text> : null}
              </View>
            );
          })}
        </View>
        <View accessibilityLiveRegion="polite" style={[styles.instruction, { borderLeftColor: palette.accent }]} testID={finished ? 'lucid-session-reflection' : `lucid-session-step-${index + 1}`}>
          <Text style={[styles.label, { color: palette.accent }]}>{progress}</Text>
          <Text style={[styles.body, { color: palette.text }]}>{finished ? session.reflectionPrompt : session.steps[index]}</Text>
          {session.id === 'mild-01' && index === 0 ? <Text style={[styles.body, { color: palette.textSecondary }]}>{program.summary}</Text> : null}
        </View>
        {index === 0 && compact ? <Text style={[styles.caption, { color: palette.textSecondary }]}>{session.objective}</Text> : null}
        {session.id === 'mild-02' && index === 0 ? cue : null}
        <View style={styles.caution}>
          <Ionicons name="shield-checkmark-outline" color={palette.amber} size={LucidIcon.sm} />
          <Text style={[styles.caption, styles.meta, { color: palette.textSecondary }]}>{session.caution}</Text>
        </View>
        {index === 0 && preparation && canPracticeOnAwakening ? (
          <>
            {!daytime ? <Text style={[styles.caption, { color: palette.textSecondary }]}>{noAlarm}</Text> : null}
            <LucidButton
              label={daytime ? preparation.chooseAwakening : preparation.chooseDay}
              icon={daytime ? 'moon-outline' : 'sunny-outline'}
              variant="secondary"
              onPress={() => setAwake(!awake)}
              testID={daytime ? 'lucid-lesson-natural-awakening' : 'lucid-lesson-daytime'}
            />
          </>
        ) : null}
      </View>
    </LucidScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 0, gap: 0 },
  footer: { width: '100%', maxWidth: 656, alignSelf: 'center' },
  secondary: { flexDirection: 'row', gap: LucidSpace.sm, justifyContent: 'center', alignItems: 'center', minHeight: 48, paddingVertical: LucidSpace.sm },
  secondaryLabel: { flexShrink: 1, fontFamily: 'Outfit_500Medium', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1] },
  hero: { marginTop: -30, justifyContent: 'flex-start' },
  top: { flexDirection: 'row', alignItems: 'center', gap: LucidSpace.md, paddingHorizontal: LucidSpace.gutter, paddingTop: 30 },
  label: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.overline[0], lineHeight: LucidType.overline[1], textTransform: 'uppercase', letterSpacing: 1 },
  onArtwork: {
    color: LucidScene.text, textShadowColor: LucidScene.shadow,
    textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 },
  },
  meta: { flex: 1 },
  copy: { paddingHorizontal: LucidSpace.gutter },
  title: { fontFamily: 'Fraunces_500Medium', fontSize: LucidType.h1[0], lineHeight: LucidType.h1[1], letterSpacing: -0.5 },
  body: { fontFamily: 'Outfit_500Medium', fontSize: LucidType.body[0], lineHeight: LucidType.body[1] },
  caption: { fontFamily: 'Outfit_500Medium', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] },
  rail: { flexDirection: 'row', justifyContent: 'center', marginVertical: LucidSpace.xs },
  node: { flex: 1, alignItems: 'center', gap: LucidSpace.xs },
  line: { position: 'absolute', top: 24, height: StyleSheet.hairlineWidth },
  left: { left: 0, right: '50%', marginRight: 24 },
  right: { left: '50%', right: 0, marginLeft: 24 },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: LucidRadius.full },
  instruction: { gap: LucidSpace.xs, paddingLeft: LucidSpace.md, borderLeftWidth: 2 },
  caution: { flexDirection: 'row', gap: LucidSpace.sm },
});
