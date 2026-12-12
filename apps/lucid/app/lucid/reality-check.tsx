import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { LucidGuideOrb } from '@/apps/lucid/core/ui/LucidGuideOrb';
import {
  LucidButton,
  LucidChoiceCard,
  LucidIconAction,
  LucidScreen,
} from '@/apps/lucid/core/ui/LucidUI';
import { PressableScale } from '@/shared/ui/motion/PressableScale';
import {
  getLucidPalette,
  LUCID_NIGHT_GROUND,
  LucidIcon,
  LucidRadius,
  LucidSpace,
  LucidType,
} from '@/apps/lucid/core/theme';
import { useLucidSubmissionId } from '@/apps/lucid/core/hooks/useLucidSubmissionId';
import { useLucidTrainer } from '@/apps/lucid/core/context/LucidTrainerContext';
import { useTheme } from '@/shared/design/ThemeContext';
import {
  MAX_LUCID_REALITY_CHECK_RESPONSE_LENGTH,
  persistLucidMindfulPauseTrigger,
  type LucidMindfulPauseTrigger,
  type LucidRealityCheckMethod,
  type LucidRealityCheckOutcome,
} from '@/apps/lucid/core/lib/model';
import { closeLucidRoute, LUCID_HOME_HREF } from '@/apps/lucid/core/lib/routes';

export const LUCID_MINDFUL_HOLD_DURATION_MS = 2_000;

const METHODS: LucidRealityCheckMethod[] = [
  'nose_breathing',
  'finger_count',
  'text_reread',
  'memory_trace',
];
const TRIGGERS = [
  'scheduled',
  'transition',
  'emotion',
  'unusual_event',
  'dream_sign',
] as const satisfies readonly LucidMindfulPauseTrigger[];
const OUTCOMES: LucidRealityCheckOutcome[] = ['awake', 'dreaming', 'uncertain'];
const STEP_COUNT = 5;

const EN_COPY = {
  eyebrow: 'Mindful pause',
  title: 'Is this a dream?',
  progress: 'Mindful-pause progress',
  step: 'Step',
  of: 'of',
  previous: 'Previous step',
  stop: 'Stop',
  observe: 'Observe',
  retrace: 'Retrace',
  test: 'Test',
  intend: 'Intend',
  stopBody: 'Hold the centre of the orb until the circle closes.',
  holdAction: 'Hold for 2 seconds',
  holding: 'Keep holding…', release: 'Release to observe',
  holdHint: 'Keep holding for two seconds. Releasing early resets the hold.',
  accessibleAlternative: 'Continue without holding',
  observeHint: 'No rush. Notice what’s around you.',
  saveFailed: 'Couldn’t save your pause. Your answers are still here.',
  observePrompt: 'Could any detail here be impossible?',
  observeBody: 'Write only what you notice, then name the anchor that brought you here.',
  observedDetail: 'Observed detail',
  observedPlaceholder: 'For example: the clock, light, text…',
  context: 'What anchored this pause?',
  continueRetrace: 'Continue to reconstruction',
  retracePrompt: 'How did you arrive here?',
  retraceBody: 'Reconstruct the last transition in one short sentence.',
  arrivalPath: 'Path to this moment',
  arrivalPlaceholder: 'I left… then…',
  continueTest: 'Continue to the test',
  testPrompt: 'Perform one test slowly',
  testBody: 'Choose the test, perform it, then record only what happened.',
  method: 'Choose a check',
  outcome: 'What did you notice?',
  awake: 'Awake',
  dreaming: 'Dreaming',
  uncertain: 'Unsure',
  continueIntention: 'Continue to intention',
  intendPrompt: 'Prepare the next dream',
  intendBody: 'Form one simple if–then intention connected to what you noticed.',
  nextDreamIntention: 'Next-dream intention',
  intentionPlaceholder: 'If I notice this again, I will…',
  save: 'Save mindful pause',
  saved: 'Pause saved',
  incomplete: 'Still to answer:',
  nose_breathing: 'Pinch nose and breathe',
  finger_count: 'Count your fingers twice',
  text_reread: 'Read, look away, read again',
  memory_trace: 'Trace the last few minutes',
  transition: 'Place or activity change',
  emotion: 'Strong emotion',
  scheduled: 'Scheduled reminder',
  unusual_event: 'Unusual event',
  dream_sign: 'Confirmed dream sign',
  chooseSign: 'Which confirmed sign?',
  noConfirmedSign: 'Confirm a dream sign in your Journal first.',
} as const;

const COPY = {
  en: EN_COPY,
  fr: {
    ...EN_COPY,
    eyebrow: 'Pause consciente', title: 'Est-ce un rêve ?', progress: 'Progression de la pause consciente', step: 'Étape', of: 'sur', previous: 'Étape précédente', stop: 'S’arrêter', observe: 'Observer', retrace: 'Retracer', test: 'Tester', intend: 'Intention', stopBody: 'Posez le doigt au centre de l’orbe et laissez le cercle se refermer.', holdAction: 'Maintenir 2 secondes', holding: 'Encore un instant…', release: 'Relâchez pour observer', holdHint: 'Maintenez deux secondes. Relâcher trop tôt réinitialise le maintien.', accessibleAlternative: 'Continuer sans maintenir', observeHint: 'Prenez le temps d’observer.', saveFailed: 'La pause n’a pas pu être enregistrée. Vos réponses sont toujours ici.', observePrompt: 'Un détail vous surprend-il ?', observeBody: 'Notez ce que vous voyez et ce qui a déclenché la pause.', observedDetail: 'Détail observé', observedPlaceholder: 'Par exemple : l’horloge, la lumière, un texte…', context: 'Qu’est-ce qui a déclenché la pause ?', continueRetrace: 'Retracer mes pas', retracePrompt: 'Comment êtes-vous arrivé ici ?', retraceBody: 'En une phrase, retracez votre dernier déplacement.', arrivalPath: 'Chemin vers cet instant', arrivalPlaceholder: 'J’ai quitté… puis…', continueTest: 'Choisir un test', testPrompt: 'Vérifiez un détail', testBody: 'Essayez un test, puis indiquez ce que vous constatez.', method: 'Choisissez un test', outcome: 'Qu’avez-vous observé ?', awake: 'Éveillé', dreaming: 'En rêve', uncertain: 'Incertain', continueIntention: 'Préparer mon intention', intendPrompt: 'Préparez le prochain rêve', intendBody: 'Imaginez retrouver ce détail dans votre prochain rêve.', nextDreamIntention: 'Intention pour le prochain rêve', intentionPlaceholder: 'Si je remarque cela à nouveau, je…', save: 'Enregistrer la pause', saved: 'Pause enregistrée', incomplete: 'À renseigner :', nose_breathing: 'Pincer le nez et respirer', finger_count: 'Compter deux fois ses doigts', text_reread: 'Lire, détourner le regard, relire', memory_trace: 'Retracer les dernières minutes', transition: 'Changement de lieu ou d’activité', emotion: 'Émotion forte', scheduled: 'Rappel planifié', unusual_event: 'Événement inhabituel', dream_sign: 'Signe onirique confirmé', chooseSign: 'Quel signe confirmé ?', noConfirmedSign: 'Confirmez d’abord un signe onirique dans votre Journal.',
  },
  es: {
    ...EN_COPY,
    eyebrow: 'Pausa consciente', title: '¿Es esto un sueño?', progress: 'Progreso de la pausa consciente', step: 'Paso', of: 'de', previous: 'Paso anterior', stop: 'Detenerse', observe: 'Observar', retrace: 'Reconstruir', test: 'Comprobar', intend: 'Intención', stopBody: 'Mantén el dedo en el centro del orbe hasta que el círculo se cierre.', holdAction: 'Mantén pulsado 2 segundos', holding: 'Un instante más…', release: 'Suelta para observar', holdHint: 'Mantén dos segundos. Soltar antes reinicia la espera.', accessibleAlternative: 'Continuar sin mantener pulsado', observeHint: 'Tómate tu tiempo para observar.', saveFailed: 'No se pudo guardar la pausa. Tus respuestas siguen aquí.', observePrompt: '¿Podría ser imposible algún detalle?', observeBody: 'Escribe solo lo que notas y nombra el anclaje que te trajo aquí.', observedDetail: 'Detalle observado', observedPlaceholder: 'Por ejemplo: el reloj, la luz, un texto…', context: '¿Qué ancló esta pausa?', continueRetrace: 'Continuar a la reconstrucción', retracePrompt: '¿Cómo llegaste aquí?', retraceBody: 'Reconstruye la última transición en una frase corta.', arrivalPath: 'Camino hasta este momento', arrivalPlaceholder: 'Salí de… y luego…', continueTest: 'Continuar a la prueba', testPrompt: 'Realiza una prueba despacio', testBody: 'Elige la prueba, hazla y registra solo lo ocurrido.', method: 'Elige una prueba', outcome: '¿Qué notaste?', awake: 'Despierto', dreaming: 'Soñando', uncertain: 'Inseguro', continueIntention: 'Continuar a la intención', intendPrompt: 'Prepara el próximo sueño', intendBody: 'Forma una intención sencilla «si… entonces…» conectada con lo observado.', nextDreamIntention: 'Intención para el próximo sueño', intentionPlaceholder: 'Si vuelvo a notar esto, voy a…', save: 'Guardar pausa', saved: 'Pausa guardada', incomplete: 'Falta responder:', nose_breathing: 'Tapar la nariz y respirar', finger_count: 'Contar los dedos dos veces', text_reread: 'Leer, apartar la vista y releer', memory_trace: 'Reconstruir los últimos minutos', transition: 'Cambio de lugar o actividad', emotion: 'Emoción fuerte', scheduled: 'Recordatorio programado', unusual_event: 'Suceso inusual', dream_sign: 'Señal onírica confirmada', chooseSign: '¿Qué señal confirmada?', noConfirmedSign: 'Confirma primero una señal onírica en tu Diario.',
  },
  de: {
    ...EN_COPY,
    eyebrow: 'Bewusste Pause', title: 'Ist das ein Traum?', progress: 'Fortschritt der bewussten Pause', step: 'Schritt', of: 'von', previous: 'Vorheriger Schritt', stop: 'Anhalten', observe: 'Beobachten', retrace: 'Zurückverfolgen', test: 'Prüfen', intend: 'Absicht', stopBody: 'Halte die Mitte der Kugel gedrückt, bis sich der Kreis schließt.', holdAction: '2 Sekunden halten', holding: 'Noch einen Moment…', release: 'Zum Beobachten loslassen', holdHint: 'Zwei Sekunden halten. Frühes Loslassen setzt den Vorgang zurück.', accessibleAlternative: 'Ohne Gedrückthalten weiter', observeHint: 'Nimm dir Zeit zum Beobachten.', saveFailed: 'Die Pause konnte nicht gespeichert werden. Deine Antworten sind noch da.', observePrompt: 'Könnte hier ein Detail unmöglich sein?', observeBody: 'Schreibe nur auf, was dir auffällt, und benenne den Anker.', observedDetail: 'Beobachtetes Detail', observedPlaceholder: 'Zum Beispiel: Uhr, Licht, Text…', context: 'Was hat diese Pause verankert?', continueRetrace: 'Weiter zur Rekonstruktion', retracePrompt: 'Wie bist du hierher gekommen?', retraceBody: 'Rekonstruiere den letzten Übergang in einem kurzen Satz.', arrivalPath: 'Weg zu diesem Moment', arrivalPlaceholder: 'Ich verließ… dann…', continueTest: 'Weiter zum Test', testPrompt: 'Führe einen Test langsam aus', testBody: 'Wähle den Test, führe ihn aus und notiere nur das Ergebnis.', method: 'Test wählen', outcome: 'Was hast du bemerkt?', awake: 'Wach', dreaming: 'Träumend', uncertain: 'Unsicher', continueIntention: 'Weiter zur Absicht', intendPrompt: 'Bereite den nächsten Traum vor', intendBody: 'Forme eine einfache Wenn-dann-Absicht passend zu deiner Beobachtung.', nextDreamIntention: 'Absicht für den nächsten Traum', intentionPlaceholder: 'Wenn ich das wieder bemerke, werde ich…', save: 'Pause speichern', saved: 'Pause gespeichert', incomplete: 'Noch offen:', nose_breathing: 'Nase zuhalten und atmen', finger_count: 'Finger zweimal zählen', text_reread: 'Lesen, wegsehen, erneut lesen', memory_trace: 'Letzte Minuten nachvollziehen', transition: 'Orts- oder Aktivitätswechsel', emotion: 'Starkes Gefühl', scheduled: 'Geplante Erinnerung', unusual_event: 'Ungewöhnliches Ereignis', dream_sign: 'Bestätigtes Traumzeichen', chooseSign: 'Welches bestätigte Zeichen?', noConfirmedSign: 'Bestätige zuerst ein Traumzeichen im Journal.',
  },
  it: {
    ...EN_COPY,
    eyebrow: 'Pausa consapevole', title: 'È un sogno?', progress: 'Avanzamento della pausa consapevole', step: 'Passaggio', of: 'di', previous: 'Passaggio precedente', stop: 'Fermarsi', observe: 'Osservare', retrace: 'Ricostruire', test: 'Verificare', intend: 'Intenzione', stopBody: 'Tieni il dito al centro della sfera finché il cerchio si chiude.', holdAction: 'Tieni premuto per 2 secondi', holding: 'Ancora un istante…', release: 'Rilascia per osservare', holdHint: 'Tieni premuto due secondi. Rilasciare prima azzera l’attesa.', accessibleAlternative: 'Continua senza tenere premuto', observeHint: 'Prenditi il tempo per osservare.', saveFailed: 'Non è stato possibile salvare la pausa. Le tue risposte sono ancora qui.', observePrompt: 'Un dettaglio potrebbe essere impossibile?', observeBody: 'Scrivi solo ciò che noti e indica l’ancora che ti ha portato qui.', observedDetail: 'Dettaglio osservato', observedPlaceholder: 'Per esempio: orologio, luce, testo…', context: 'Cosa ha ancorato questa pausa?', continueRetrace: 'Continua alla ricostruzione', retracePrompt: 'Come sei arrivato qui?', retraceBody: 'Ricostruisci l’ultima transizione in una frase breve.', arrivalPath: 'Percorso fino a questo momento', arrivalPlaceholder: 'Ho lasciato… poi…', continueTest: 'Continua al test', testPrompt: 'Esegui lentamente un test', testBody: 'Scegli il test, eseguilo e registra solo ciò che è successo.', method: 'Scegli un test', outcome: 'Cosa hai notato?', awake: 'Sveglio', dreaming: 'In sogno', uncertain: 'Incerto', continueIntention: 'Continua all’intenzione', intendPrompt: 'Prepara il prossimo sogno', intendBody: 'Forma una semplice intenzione «se… allora…» collegata a ciò che hai notato.', nextDreamIntention: 'Intenzione per il prossimo sogno', intentionPlaceholder: 'Se lo noto di nuovo, allora…', save: 'Salva pausa', saved: 'Pausa salvata', incomplete: 'Ancora da indicare:', nose_breathing: 'Chiudi il naso e respira', finger_count: 'Conta le dita due volte', text_reread: 'Leggi, distogli lo sguardo, rileggi', memory_trace: 'Ripercorri gli ultimi minuti', transition: 'Cambio di luogo o attività', emotion: 'Emozione forte', scheduled: 'Promemoria programmato', unusual_event: 'Evento insolito', dream_sign: 'Segnale onirico confermato', chooseSign: 'Quale segnale confermato?', noConfirmedSign: 'Conferma prima un segnale onirico nel Diario.',
  },
} as const;

type StepIndex = 0 | 1 | 2 | 3 | 4;

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default function LucidRealityCheckScreen() {
  const params = useLocalSearchParams<{ signId?: string | string[] }>();
  const targetedSignId = firstParam(params.signId);

  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 710 || fontScale > 1.2;
  const orbSize = Math.max(136, Math.min(328, width - 2 * LucidSpace.gutter, height - (compact ? 394 : 474)));
  const systemReduceMotion = useReducedMotion();
  const { content, state, activeDreamSigns = [], addRealityCheck, userScope } = useLucidTrainer();
  const copy = COPY[content.locale];
  const reduceMotion = systemReduceMotion || (state?.onboarding.accessibility?.reduceMotion ?? false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [step, setStep] = useState<StepIndex>(0);
  const [holdPhase, setHoldPhase] = useState<'idle' | 'holding' | 'ready'>('idle');
  const holdEarned = useRef(false);
  const [observedDetail, setObservedDetail] = useState('');
  const [arrivalPath, setArrivalPath] = useState('');
  const [nextDreamIntention, setNextDreamIntention] = useState('');
  const [method, setMethod] = useState<LucidRealityCheckMethod | null>(null);
  const targetedDreamSignId = activeDreamSigns.some((sign) => sign.id === targetedSignId)
    ? targetedSignId
    : null;
  const [userChoseAnchor, setUserChoseAnchor] = useState(false);
  const [userTrigger, setUserTrigger] = useState<LucidMindfulPauseTrigger | null>(null);
  const [userSelectedDreamSignId, setUserSelectedDreamSignId] = useState<string | null>(null);
  const trigger = userChoseAnchor
    ? userTrigger
    : targetedDreamSignId
      ? 'dream_sign'
      : null;
  const selectedDreamSignId = userChoseAnchor
    ? userSelectedDreamSignId
    : targetedDreamSignId;
  const [outcome, setOutcome] = useState<LucidRealityCheckOutcome | null>(null);
  const saveLocked = useRef(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const saving = saveState === 'saving';
  const steps = [copy.stop, copy.observe, copy.retrace, copy.test, copy.intend];
  const prompts = [copy.title, copy.observePrompt, copy.retracePrompt, copy.testPrompt, copy.intendPrompt];
  const bodies = [reduceMotion ? copy.holdHint : copy.stopBody, copy.observeBody, copy.retraceBody, copy.testBody, copy.intendBody];
  const selectedDreamSign = activeDreamSigns.find((sign) => sign.id === selectedDreamSignId);
  const close = () => closeLucidRoute(router, LUCID_HOME_HREF);
  const progressLabel = `${copy.progress}, ${copy.step} ${step + 1} ${copy.of} ${STEP_COUNT}, ${steps[step]}`;

  const clearHoldTimer = useCallback(() => {
    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  }, []);
  const completeHold = useCallback(() => {
    clearHoldTimer();
    holdEarned.current = false;
    setHoldPhase('idle');
    setStep(1);
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, [clearHoldTimer]);
  const beginHold = () => {
    if (holdTimer.current !== null) return;
    holdEarned.current = false;
    setHoldPhase('holding');
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      holdEarned.current = true;
      setHoldPhase('ready');
      AccessibilityInfo?.announceForAccessibility?.(copy.release);
    }, LUCID_MINDFUL_HOLD_DURATION_MS);
  };
  const cancelHold = useCallback(() => {
    clearHoldTimer();
    holdEarned.current = false;
    setHoldPhase('idle');
  }, [clearHoldTimer]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') cancelHold();
    });
    return () => {
      subscription.remove();
      clearHoldTimer();
    };
  }, [cancelHold, clearHoldTimer]);
  useEffect(() => { AccessibilityInfo?.announceForAccessibility?.(progressLabel); }, [progressLabel]);

  const missing = useMemo(() => {
    if (step === 0) return [];
    if (step === 1) {
      const required: (string | null)[] = [
        observedDetail.trim() ? null : copy.observedDetail,
        trigger ? null : copy.context,
        trigger === 'dream_sign' && !selectedDreamSign ? copy.chooseSign : null,
      ];
      return required.filter((value): value is string => value !== null);
    }
    if (step === 2) return arrivalPath.trim() ? [] : [copy.arrivalPath];
    if (step === 3) {
      const required: (string | null)[] = [method ? null : copy.method, outcome ? null : copy.outcome];
      return required.filter((value): value is string => value !== null);
    }
    return nextDreamIntention.trim() ? [] : [copy.nextDreamIntention];
  }, [arrivalPath, copy, method, nextDreamIntention, observedDetail, outcome, selectedDreamSign, step, trigger]);

  const submissionId = useLucidSubmissionId(userScope);
  const save = async () => {
    if (saveLocked.current || step !== 4 || !observedDetail.trim() || !arrivalPath.trim() ||
        !nextDreamIntention.trim() || method === null || outcome === null) return;
    if (!trigger || (trigger === 'dream_sign' && !selectedDreamSign)) {
      setStep(1);
      return;
    }
    // Keep the lock after a successful write, including the frame before the receipt mounts.
    saveLocked.current = true;
    setSaveState('saving');
    try {
      const persisted = persistLucidMindfulPauseTrigger(trigger);
      await addRealityCheck({
        submissionId: submissionId(),
        method, ...persisted, outcome, mindful: true,
        observedDetail: observedDetail.trim(),
        arrivalPath: arrivalPath.trim(),
        nextDreamIntention: nextDreamIntention.trim(),
        ...(trigger === 'dream_sign' && selectedDreamSign ? { dreamSignId: selectedDreamSign.id, dreamSignLabel: selectedDreamSign.label } : {}),
      });
    } catch {
      saveLocked.current = false;
      setSaveState('error');
      return;
    }
    setSaveState('saved');
    AccessibilityInfo?.announceForAccessibility?.(copy.saved);
    if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };
  const advance = () => {
    if (missing.length > 0) return;
    if (step === 4) void save();
    else setStep((step + 1) as StepIndex);
  };
  const actionLabels = [copy.accessibleAlternative, copy.continueRetrace, copy.continueTest, copy.continueIntention, copy.save];
  const saved = saveState === 'saved';
  const compactLayout = compact ? styles.compactContent : styles.screenContent;

  const selectTrigger = (item: LucidMindfulPauseTrigger) => {
    setUserChoseAnchor(true);
    setUserTrigger(item);
    setUserSelectedDreamSignId(item === 'dream_sign' ? selectedDreamSignId : null);
  };

  return (
    <LucidScreen
      key={saved ? 'saved' : step}
      eyebrow={copy.eyebrow}
      trailing={saved || saving ? undefined : (
        <LucidIconAction label={content.chrome.common.cancel} icon="close" onPress={close} />
      )}
      background={(
        <View pointerEvents="none" style={[styles.sky, { opacity: mode === 'dark' ? 0.4 : 0.1 }]}>
          <Image
            accessible={false}
            contentFit="cover"
            contentPosition="top"
            source={require('@/assets/images/lucid/progress-constellation.webp')}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={[`${palette.backgroundDeep}00`, palette.backgroundDeep]}
            style={StyleSheet.absoluteFill}
          />
        </View>
      )}
      testID="lucid-reality-check"
      contentStyle={compactLayout}
      footer={(
        <View style={styles.footerActions}>
          {saved ? (
            <LucidButton
              label={content.chrome.common.done}
              icon="checkmark"
              onPress={close}
              testID="lucid-reality-done"
            />
          ) : (
            <>
              {saveState === 'error' ? (
                <Text accessibilityRole="alert" style={[styles.body, { color: palette.danger }]}>
                  {copy.saveFailed}
                </Text>
              ) : null}
              <LucidButton
                label={actionLabels[step]}
                icon={step === 4 ? 'checkmark' : 'arrow-forward'}
                disabled={missing.length > 0}
                disabledReason={missing.length ? `${copy.incomplete} ${missing.join(', ')}` : undefined}
                loading={saving}
                onPress={step === 0 ? completeHold : advance}
                testID={step === 0 ? 'lucid-reality-hold-alternative' : 'lucid-reality-save'}
              />
              {step > 0 ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={copy.previous}
                  disabled={saving}
                  onPress={() => {
                    setSaveState('idle');
                    setStep((step - 1) as StepIndex);
                  }}
                  testID="lucid-reality-previous"
                  style={styles.previousAction}
                >
                  <Text style={[styles.previousLabel, { color: palette.textSecondary }]}>{copy.previous}</Text>
                </PressableScale>
              ) : null}
            </>
          )}
        </View>
      )}
    >
      {saved ? (
        <View accessibilityLiveRegion="polite" style={[styles.hero, !compact && styles.receipt]} testID="lucid-reality-saved">
          <Ionicons color={palette.accent} name="checkmark-circle-outline" size={LucidIcon.xl} />
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{copy.saved}</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {content.realityChecks.completionPrompt}
          </Text>
          <Text style={[styles.subtitle, { color: palette.text }]}>{observedDetail.trim()}</Text>
          <Text style={[styles.stepLabel, styles.receiptCaption, { color: palette.accent }]}>
            {copy.nextDreamIntention}
          </Text>
          <Text style={[styles.subtitle, { color: palette.text }]}>{nextDreamIntention.trim()}</Text>
        </View>
      ) : (
        <>
          <View style={styles.hero} testID={`lucid-reality-step-${step + 1}`}>
            <Text style={[styles.stepLabel, { color: palette.accent }]}>
              {`${copy.step} ${step + 1} · ${steps[step]}`}
            </Text>
            <Text
              accessibilityRole="header"
              style={[styles.title, (step !== 0 || compact) && styles.compactTitle, { color: palette.text }]}
            >
              {prompts[step]}
            </Text>
            <Text style={[styles.subtitle, { color: palette.textSecondary }]}>{bodies[step]}</Text>
          </View>
          {step === 0 ? (
            <View style={styles.hero}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copy.holdAction}
                accessibilityHint={copy.holdHint}
                onPressIn={beginHold}
                onPressOut={(event) => {
                  clearHoldTimer();
                  setHoldPhase('idle');
                  // Enter sends its click on keydown, unlike touch, mouse and Space.
                  const input = event.nativeEvent ?? event;
                  if ('key' in input && input.key === 'Enter' && holdEarned.current) {
                    completeHold();
                  }
                }}
                onPress={() => {
                  // Consume the release here so its click cannot select a choice on the next step.
                  if (holdEarned.current) completeHold();
                }}
                onBlur={cancelHold}
                testID="lucid-reality-hold"
                style={[styles.holdButton, { width: orbSize }]}
              >
                <LucidGuideOrb size="target" reduceMotion />
                <View style={[StyleSheet.absoluteFill, styles.centre]} pointerEvents="none">
                  <Ionicons name="eye-outline" size={LucidIcon.xl} color={LUCID_NIGHT_GROUND} />
                </View>
                {holdPhase !== 'idle' ? <HoldRing color={palette.accent} reduceMotion={reduceMotion} /> : null}
              </Pressable>
              <Text style={[styles.holdLabel, { color: palette.accent }]}>
                {holdPhase === 'ready' ? copy.release : holdPhase === 'holding' ? copy.holding : copy.holdAction}
              </Text>
            </View>
          ) : null}
          <StepRail current={step} labels={steps} progressLabel={progressLabel} />
          {step === 0 ? (
            <Text style={[styles.hint, { color: palette.textSecondary }]}>{copy.observeHint}</Text>
          ) : null}
          {step === 1 ? (
            <View style={styles.group}>
              <ShortResponseField
                label={copy.observedDetail}
                placeholder={copy.observedPlaceholder}
                value={observedDetail}
                onChangeText={setObservedDetail}
                testID="lucid-reality-observed-detail"
              />
              <View accessibilityRole="radiogroup" accessibilityLabel={copy.context} style={styles.wrap}>
                {TRIGGERS.map((item) => (
                  <LucidPillButton
                    key={item}
                    label={copy[item]}
                    groupLabel={copy.context}
                    selected={trigger === item}
                    onPress={() => selectTrigger(item)}
                    testID={`lucid-reality-context-${item}`}
                  />
                ))}
              </View>
              {trigger === 'dream_sign' && activeDreamSigns.length ? (
                <View accessibilityRole="radiogroup" accessibilityLabel={copy.chooseSign} style={styles.wrap}>
                  {activeDreamSigns.map((sign) => (
                    <LucidPillButton
                      key={sign.id}
                      label={sign.label}
                      groupLabel={copy.chooseSign}
                      selected={selectedDreamSignId === sign.id}
                      onPress={() => {
                        setUserChoseAnchor(true);
                        setUserTrigger('dream_sign');
                        setUserSelectedDreamSignId(sign.id);
                      }}
                      testID={`lucid-reality-sign-${sign.id}`}
                    />
                  ))}
                </View>
              ) : trigger === 'dream_sign' ? (
                <Text style={[styles.body, { color: palette.textSecondary }]}>{copy.noConfirmedSign}</Text>
              ) : null}
            </View>
          ) : null}
          {step === 2 ? (
            <ShortResponseField
              label={copy.arrivalPath}
              placeholder={copy.arrivalPlaceholder}
              value={arrivalPath}
              onChangeText={setArrivalPath}
              testID="lucid-reality-arrival-path"
            />
          ) : null}
          {step === 3 ? (
            <View style={styles.group}>
              <View accessibilityRole="radiogroup" accessibilityLabel={copy.method} style={styles.group}>
                {METHODS.map((item) => (
                  <LucidChoiceCard
                    key={item}
                    title={copy[item]}
                    selected={method === item}
                    onPress={() => setMethod(item)}
                    icon={item === 'nose_breathing' ? 'fitness' : item === 'finger_count' ? 'hand-left' : item === 'text_reread' ? 'text' : 'time'}
                    testID={`lucid-reality-method-${item}`}
                  />
                ))}
              </View>
              <View accessibilityRole="radiogroup" accessibilityLabel={copy.outcome} style={styles.wrap}>
                {OUTCOMES.map((item) => (
                  <LucidPillButton
                    key={item}
                    label={copy[item]}
                    groupLabel={copy.outcome}
                    selected={outcome === item}
                    onPress={() => setOutcome(item)}
                    testID={`lucid-reality-outcome-${item}`}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {step === 4 ? (
            <ShortResponseField
              label={copy.nextDreamIntention}
              placeholder={copy.intentionPlaceholder}
              value={nextDreamIntention}
              onChangeText={setNextDreamIntention}
              testID="lucid-reality-next-intention"
              editable={!saving}
            />
          ) : null}
        </>
      )}
    </LucidScreen>
  );
}

function ShortResponseField({ label, placeholder, value, onChangeText, testID, editable = true }: {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (value: string) => void;
  testID: string;
  editable?: boolean;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <View style={styles.fieldGroup}>
      <Text style={[styles.fieldLabel, { color: palette.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        editable={editable}
        maxLength={MAX_LUCID_REALITY_CHECK_RESPONSE_LENGTH}
        multiline
        onChangeText={(next) => onChangeText(next.slice(0, MAX_LUCID_REALITY_CHECK_RESPONSE_LENGTH))}
        placeholder={placeholder}
        placeholderTextColor={palette.textMuted}
        style={[
          styles.textInput,
          { backgroundColor: palette.surfaceRaised, borderColor: palette.borderInteractive, color: palette.text },
        ]}
        testID={testID}
        value={value}
      />
    </View>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const RING_RADIUS = 44;
const RING_LENGTH = Math.PI * 2 * RING_RADIUS;

// The arc only exists while pressed. Releasing also cancels the real timer in the screen.
function HoldRing({ color, reduceMotion }: { color: string; reduceMotion: boolean }) {
  const offset = useSharedValue(RING_LENGTH);
  useEffect(() => {
    if (reduceMotion) return;
    offset.set(withTiming(0, { duration: LUCID_MINDFUL_HOLD_DURATION_MS, easing: Easing.linear }));
    return () => cancelAnimation(offset);
  }, [offset, reduceMotion]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: offset.get() }));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ring]} testID="lucid-reality-ring">
      <Svg viewBox="0 0 100 100" width="100%" height="100%">
        {reduceMotion ? (
          <Circle cx={50} cy={50} r={RING_RADIUS} stroke={color} fill="none" />
        ) : (
          <AnimatedCircle
            cx={50}
            cy={50}
            r={RING_RADIUS}
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeDasharray={[RING_LENGTH, RING_LENGTH]}
            animatedProps={animatedProps}
          />
        )}
      </Svg>
    </View>
  );
}

function StepRail({ current, labels, progressLabel }: {
  current: StepIndex;
  labels: string[];
  progressLabel: string;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={progressLabel}
      accessibilityValue={{ min: 1, max: STEP_COUNT, now: current + 1 }}
      style={styles.stepRail}
    >
      {labels.map((label, index) => (
        <View
          key={label}
          style={[styles.stepLine, { backgroundColor: index <= current ? palette.accent : palette.border }]}
        />
      ))}
    </View>
  );
}

function LucidPillButton({ label, groupLabel, selected, onPress, testID }: { label: string; groupLabel: string; selected: boolean; onPress: () => void; testID: string }) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return <PressableScale accessibilityRole="radio" accessibilityLabel={`${groupLabel}, ${label}`} accessibilityState={{ selected, checked: selected }} onPress={onPress} testID={testID} transitionProperties={['backgroundColor', 'borderColor']} style={[styles.pillButton, { backgroundColor: selected ? palette.accentSoft : palette.surfaceRaised, borderColor: selected ? palette.accent : palette.borderInteractive }]}><Text style={[styles.pillButtonLabel, { color: selected ? palette.accentOn : palette.textSecondary }]}>{label}</Text></PressableScale>;
}

const styles = StyleSheet.create({
  sky: { position: 'absolute', top: 0, width: '100%', height: '68%' },
  screenContent: { gap: LucidSpace.lg, paddingBottom: LucidSpace.md },
  compactContent: { gap: LucidSpace.sm, paddingBottom: LucidSpace.sm },
  hero: { alignItems: 'center', gap: LucidSpace.sm },
  title: { maxWidth: 520, fontFamily: 'Fraunces_500Medium', fontSize: LucidType.display[0], lineHeight: LucidType.display[1], letterSpacing: -0.8, textAlign: 'center' },
  compactTitle: { fontSize: LucidType.h1[0], lineHeight: LucidType.h1[1] },
  subtitle: { maxWidth: 380, fontFamily: 'Outfit_400Regular', fontSize: LucidType.body[0], lineHeight: LucidType.body[1], textAlign: 'center' },
  stepRail: { flexDirection: 'row', alignSelf: 'center', gap: LucidSpace.sm },
  stepLine: { width: 30, height: 4, borderRadius: LucidRadius.full },
  stepLabel: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.overline[0], lineHeight: LucidType.overline[1], letterSpacing: 1, textTransform: 'uppercase' },
  body: { fontFamily: 'Outfit_400Regular', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1] },
  hint: { fontFamily: 'Outfit_400Regular', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1], textAlign: 'center' },
  group: { gap: LucidSpace.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: LucidSpace.sm },
  receipt: { marginTop: LucidSpace.xl, gap: LucidSpace.lg },
  receiptCaption: { marginTop: LucidSpace.lg, textAlign: 'center' },
  holdButton: { aspectRatio: 1, maxWidth: '100%', borderRadius: LucidRadius.full },
  ring: { transform: [{ rotate: '-90deg' }] },
  centre: { alignItems: 'center', justifyContent: 'center' },
  holdLabel: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.body[0], lineHeight: LucidType.body[1], textAlign: 'center' },
  fieldGroup: { gap: LucidSpace.sm },
  fieldLabel: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] },
  textInput: { minHeight: 88, borderRadius: LucidRadius.lg, borderWidth: 1, paddingHorizontal: LucidSpace.md, paddingVertical: LucidSpace.md, fontFamily: 'Outfit_400Regular', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1], textAlignVertical: 'top' },
  pillButton: { minHeight: 44, justifyContent: 'center', borderRadius: LucidRadius.lg, borderWidth: 1, paddingHorizontal: LucidSpace.md, paddingVertical: LucidSpace.md },
  pillButtonLabel: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] },
  footerActions: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: LucidSpace.xs },
  previousAction: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: LucidRadius.lg },
  previousLabel: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] },
});
