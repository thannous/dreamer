import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { LucidArtworkEdge, lucidArtworkDepth } from '@/apps/lucid/core/ui/LucidArtworkEdge';
import { lucidArtworkShade } from '@/apps/lucid/core/ui/artworkFade';
import { LucidButton, LucidCard, LucidIconAction, LucidScreen } from '@/apps/lucid/core/ui/LucidUI';
import { getLucidPalette, LucidIcon, LucidScene, LucidPress, LucidRadius, LucidSpace, LucidType } from '@/apps/lucid/core/theme';
import { useLucidSubmissionId } from '@/apps/lucid/core/hooks/useLucidSubmissionId';
import { useLucidTrainer } from '@/apps/lucid/core/context/LucidTrainerContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useLucidNow } from '@/apps/lucid/core/hooks/useLucidNow';
import {
  getLucidDateKeyInTimeZone,
  LUCID_MORNING_VOICE_AUTOSTART_HREF,
  parseLucidMorningVoiceNoteIdParam,
  queueLucidMorningConfirmation,
  resolveLucidMorningVoiceRecallText,
  resolvePreviousNightTechniqueLink,
} from '@/apps/lucid/core/lib/morningCapture';
import type {
  LucidDreamCaptureMode,
  LucidExperimentResult,
  LucidNightCueOutcome,
  LucidPersonalFactor,
  LucidTechnique,
} from '@/apps/lucid/core/lib/model';
import { closeLucidRoute, LUCID_HOME_HREF } from '@/apps/lucid/core/lib/routes';
import { useLucidMorningDraft } from '@/apps/lucid/features/morning-draft/useLucidMorningDraft';
import { getLucidMorningVoiceNote, linkStoredLucidMorningVoiceNoteToExperiment } from '@/apps/lucid/features/morning-voice/storage';

const FACTORS: LucidPersonalFactor[] = ['stress', 'alcohol', 'caffeine_late', 'exercise', 'screen_late', 'sleep_debt', 'unusual_schedule'];
const CUE_OUTCOMES: readonly LucidNightCueOutcome[] = [
  'not_heard',
  'heard_in_dream',
  'heard_woke',
  'indeterminate',
];
const COPY = {
  en: {
    eyebrow: 'On waking',
    title: 'What’s left of your dream?',
    fragment: 'Your fragment',
    saveDream: 'Save dream',
    saveFailed: 'Couldn’t save. Your text is still here.',
    linkFailed: 'Saved, but the voice note couldn’t be linked.',
    draftRestored: 'The words you had not saved are back.',
    draftErase: 'Erase these words',
    draftDated: 'They will be saved for {date}.',
    retry: 'Retry link',
    speak: 'Speak',
    speakHint: 'The first tap asks for the microphone. Recording starts only if you allow it. Audio stays on this device and is not synced.',
    linkedVoice: 'Voice note attached',
    linkedVoiceHint: 'This local recording will be attached when you save the morning capture. Nothing is uploaded.',
    nothing: 'Nothing for now',
    recallTitle: 'Write what remains',
    recallPlaceholder: 'A place, a feeling, a fragment…',
    recallNeeded: 'Add a few words before continuing.',
    cue: 'Did you notice a night cue?',
    cue_not_heard: 'Not heard',
    cue_heard_in_dream: 'Heard in the dream',
    cue_heard_woke: 'Heard and woke me',
    cue_indeterminate: 'Unsure',
    linkedPractice: 'Practice linked',
    linkedPracticeHint: 'From a completed program practice, not a technique you reported just now.',
    details: 'Add optional details',
    detailsTitle: 'Optional details',
    detailsHint: 'Skip anything you do not want to answer.',
    detailsDone: 'Back to entry',
    unset: 'Leave unset',
    technique: 'Which practice did you try?',
    prep: 'How long did you prepare?',
    minutes: 'minutes',
    result: 'What do you remember about lucidity?',
    none: 'No lucidity',
    pre_lucid: 'Almost lucid',
    lucid: 'Lucid',
    recall: 'How much of the scene remains?',
    lucidity: 'How aware did you feel?',
    sleep: 'How did your sleep feel?',
    factors: 'Anything to keep in mind?',
    notes: 'A few neutral details',
    placeholder: 'Optional',
    outOf: 'out of',
    save: 'Save this morning',
    saved: 'Saved offline',
    back: 'Back',
    nothingSummary: 'Nothing captured for now',
    stress: 'Stress',
    alcohol: 'Alcohol',
    caffeine_late: 'Late caffeine',
    exercise: 'Exercise',
    screen_late: 'Late screen',
    sleep_debt: 'Sleep debt',
    unusual_schedule: 'Unusual schedule',
  },
  fr: {
    eyebrow: 'Au réveil',
    title: 'Que reste-t-il de votre rêve ?',
    fragment: 'Votre fragment',
    saveDream: 'Enregistrer le rêve',
    saveFailed: 'Échec de l’enregistrement. Votre texte est toujours là.',
    linkFailed: 'Enregistré, mais la note vocale n’a pas pu être rattachée.',
    draftRestored: 'Vos mots non enregistrés sont de retour.',
    draftErase: 'Effacer ces mots',
    draftDated: 'Ils seront enregistrés à la date du {date}.',
    retry: 'Réessayer la liaison',
    speak: 'Parler',
    speakHint: 'Le premier appui demande le micro. L’enregistrement commence seulement si vous l’autorisez. L’audio reste sur cet appareil et n’est pas synchronisé.',
    linkedVoice: 'Note vocale rattachée',
    linkedVoiceHint: 'Cet enregistrement local sera rattaché quand vous enregistrerez la capture du matin. Rien n’est envoyé.',
    nothing: 'Rien pour l’instant',
    recallTitle: 'Écrivez ce qui reste',
    recallPlaceholder: 'Une porte, une couleur, un lieu…',
    recallNeeded: 'Quelques mots suffisent.',
    cue: 'Avez-vous remarqué un signal nocturne ?',
    cue_not_heard: 'Non entendu',
    cue_heard_in_dream: 'Entendu dans le rêve',
    cue_heard_woke: 'Il m’a réveillé·e',
    cue_indeterminate: 'Incertain',
    linkedPractice: 'Pratique liée',
    linkedPracticeHint: 'D’une pratique de programme déjà réalisée, pas d’une technique que vous venez de déclarer.',
    details: 'Ajouter des détails facultatifs',
    detailsTitle: 'Détails facultatifs',
    detailsHint: 'Passez tout ce que vous ne souhaitez pas renseigner.',
    detailsDone: 'Retour à la saisie',
    unset: 'Laisser vide',
    technique: 'Quelle pratique avez-vous essayée ?',
    prep: 'Durée de préparation',
    minutes: 'minutes',
    result: 'Que retenez-vous de la lucidité ?',
    none: 'Pas de lucidité',
    pre_lucid: 'Presque lucide',
    lucid: 'Lucide',
    recall: 'Que reste-t-il de la scène ?',
    lucidity: 'À quel point étiez-vous conscient·e ?',
    sleep: 'Comment votre sommeil vous a-t-il semblé ?',
    factors: 'Quel contexte retenir ?',
    notes: 'Notes sur la nuit',
    placeholder: 'Facultatif',
    outOf: 'sur',
    save: 'Enregistrer le bilan',
    saved: 'Enregistré hors ligne',
    back: 'Retour',
    nothingSummary: 'Rien capturé pour l’instant',
    stress: 'Stress',
    alcohol: 'Alcool',
    caffeine_late: 'Caféine tardive',
    exercise: 'Exercice',
    screen_late: 'Écran tardif',
    sleep_debt: 'Dette de sommeil',
    unusual_schedule: 'Horaire inhabituel',
  },
  es: {
    eyebrow: 'Al despertar',
    title: '¿Qué queda de tu sueño?',
    fragment: 'Tu fragmento',
    saveDream: 'Guardar el sueño',
    saveFailed: 'No se pudo guardar. Tu texto sigue aquí.',
    linkFailed: 'Guardado, pero no se pudo vincular la nota de voz.',
    draftRestored: 'Han vuelto las palabras que no habías guardado.',
    draftErase: 'Borrar estas palabras',
    draftDated: 'Se guardarán con fecha del {date}.',
    retry: 'Reintentar vinculación',
    speak: 'Hablar',
    speakHint: 'El primer toque pide el micrófono. La grabación empieza solo si lo permites. El audio permanece en este dispositivo y no se sincroniza.',
    linkedVoice: 'Nota de voz vinculada',
    linkedVoiceHint: 'Esta grabación local se vinculará al guardar la captura de la mañana. Nada se sube.',
    nothing: 'Nada por ahora',
    recallTitle: 'Escribe lo que queda',
    recallPlaceholder: 'Un lugar, una sensación, un fragmento…',
    recallNeeded: 'Añade unas palabras antes de continuar.',
    cue: '¿Notaste una señal nocturna?',
    cue_not_heard: 'No la oí',
    cue_heard_in_dream: 'La oí en el sueño',
    cue_heard_woke: 'La oí y me despertó',
    cue_indeterminate: 'No estoy seguro',
    linkedPractice: 'Práctica vinculada',
    linkedPracticeHint: 'De una práctica de programa ya hecha, no de una técnica que acabas de indicar.',
    details: 'Añadir detalles opcionales',
    detailsTitle: 'Detalles opcionales',
    detailsHint: 'Omite lo que no quieras responder.',
    detailsDone: 'Volver a la entrada',
    unset: 'Dejar en blanco',
    technique: '¿Qué práctica probaste?',
    prep: '¿Cuánto te preparaste?',
    minutes: 'minutos',
    result: '¿Qué recuerdas sobre la lucidez?',
    none: 'Sin lucidez',
    pre_lucid: 'Casi lúcido',
    lucid: 'Lúcido',
    recall: '¿Cuánto queda de la escena?',
    lucidity: '¿Qué tan consciente te sentiste?',
    sleep: '¿Cómo sentiste el sueño?',
    factors: '¿Algo que tener en cuenta?',
    notes: 'Algunos detalles neutrales',
    placeholder: 'Opcional',
    outOf: 'de',
    save: 'Guardar esta mañana',
    saved: 'Guardado sin conexión',
    back: 'Atrás',
    nothingSummary: 'Nada capturado por ahora',
    stress: 'Estrés',
    alcohol: 'Alcohol',
    caffeine_late: 'Cafeína tardía',
    exercise: 'Ejercicio',
    screen_late: 'Pantalla tardía',
    sleep_debt: 'Deuda de sueño',
    unusual_schedule: 'Horario inusual',
  },
  de: {
    eyebrow: 'Beim Aufwachen',
    title: 'Was bleibt von deinem Traum?',
    fragment: 'Dein Fragment',
    saveDream: 'Traum speichern',
    saveFailed: 'Speichern fehlgeschlagen. Dein Text ist noch da.',
    linkFailed: 'Gespeichert, aber die Sprachnotiz konnte nicht verknüpft werden.',
    draftRestored: 'Deine nicht gespeicherten Worte sind wieder da.',
    draftErase: 'Diese Worte löschen',
    draftDated: 'Sie werden mit dem Datum {date} gespeichert.',
    retry: 'Erneut verknüpfen',
    speak: 'Sprechen',
    speakHint: 'Der erste Tipp fragt nach dem Mikrofon. Die Aufnahme startet nur, wenn du zustimmst. Das Audio bleibt auf diesem Gerät und wird nicht synchronisiert.',
    linkedVoice: 'Sprachnotiz verknüpft',
    linkedVoiceHint: 'Diese lokale Aufnahme wird verknüpft, wenn du die Morgennotiz speicherst. Es wird nichts hochgeladen.',
    nothing: 'Jetzt nichts',
    recallTitle: 'Schreib auf, was bleibt',
    recallPlaceholder: 'Ein Ort, ein Gefühl, ein Fragment…',
    recallNeeded: 'Füge ein paar Worte hinzu, bevor du weitergehst.',
    cue: 'Hast du ein Nachtsignal bemerkt?',
    cue_not_heard: 'Nicht gehört',
    cue_heard_in_dream: 'Im Traum gehört',
    cue_heard_woke: 'Gehört und aufgewacht',
    cue_indeterminate: 'Unsicher',
    linkedPractice: 'Übung verknüpft',
    linkedPracticeHint: 'Aus einer abgeschlossenen Programmübung, nicht aus einer gerade angegebenen Technik.',
    details: 'Optionale Details hinzufügen',
    detailsTitle: 'Optionale Details',
    detailsHint: 'Überspringe, was du nicht beantworten möchtest.',
    detailsDone: 'Zurück zum Eintrag',
    unset: 'Offen lassen',
    technique: 'Welche Übung hast du ausprobiert?',
    prep: 'Wie lange hast du dich vorbereitet?',
    minutes: 'Minuten',
    result: 'Was merkst du zur Klarheit?',
    none: 'Keine Klarheit',
    pre_lucid: 'Fast klar',
    lucid: 'Klar',
    recall: 'Wie viel von der Szene bleibt?',
    lucidity: 'Wie bewusst hast du dich gefühlt?',
    sleep: 'Wie hat sich dein Schlaf angefühlt?',
    factors: 'Gibt es etwas zu beachten?',
    notes: 'Einige neutrale Details',
    placeholder: 'Optional',
    outOf: 'von',
    save: 'Morgennotiz speichern',
    saved: 'Offline gespeichert',
    back: 'Zurück',
    nothingSummary: 'Jetzt nichts festgehalten',
    stress: 'Stress',
    alcohol: 'Alkohol',
    caffeine_late: 'Spätes Koffein',
    exercise: 'Bewegung',
    screen_late: 'Später Bildschirm',
    sleep_debt: 'Schlafdefizit',
    unusual_schedule: 'Ungewöhnlicher Rhythmus',
  },
  it: {
    eyebrow: 'Al risveglio',
    title: 'Cosa resta del tuo sogno?',
    fragment: 'Il tuo frammento',
    saveDream: 'Salva il sogno',
    saveFailed: 'Salvataggio non riuscito. Il testo è ancora qui.',
    linkFailed: 'Salvato, ma non è stato possibile collegare la nota vocale.',
    draftRestored: 'Le parole che non avevi salvato sono tornate.',
    draftErase: 'Cancella queste parole',
    draftDated: 'Saranno salvate con la data del {date}.',
    retry: 'Riprova il collegamento',
    speak: 'Parlare',
    speakHint: 'Il primo tap chiede il microfono. La registrazione inizia solo se lo consenti. L’audio resta su questo dispositivo e non viene sincronizzato.',
    linkedVoice: 'Nota vocale collegata',
    linkedVoiceHint: 'Questa registrazione locale verrà collegata quando salvi la cattura del mattino. Niente viene inviato.',
    nothing: 'Niente per ora',
    recallTitle: 'Scrivi ciò che resta',
    recallPlaceholder: 'Un luogo, una sensazione, un frammento…',
    recallNeeded: 'Aggiungi qualche parola prima di continuare.',
    cue: 'Hai notato un segnale notturno?',
    cue_not_heard: 'Non udito',
    cue_heard_in_dream: 'Udito nel sogno',
    cue_heard_woke: 'Udito e mi ha svegliato',
    cue_indeterminate: 'Incerto',
    linkedPractice: 'Pratica collegata',
    linkedPracticeHint: 'Da una pratica di programma già svolta, non da una tecnica che hai appena indicato.',
    details: 'Aggiungi dettagli facoltativi',
    detailsTitle: 'Dettagli facoltativi',
    detailsHint: 'Salta ciò che non vuoi indicare.',
    detailsDone: 'Torna alla nota',
    unset: 'Lascia vuoto',
    technique: 'Quale pratica hai provato?',
    prep: 'Per quanto tempo ti sei preparato?',
    minutes: 'minuti',
    result: 'Cosa ricordi della lucidità?',
    none: 'Nessuna lucidità',
    pre_lucid: 'Quasi lucido',
    lucid: 'Lucido',
    recall: 'Quanto resta della scena?',
    lucidity: 'Quanto ti sei sentito consapevole?',
    sleep: 'Come hai percepito il sonno?',
    factors: 'Qualcosa da tenere a mente?',
    notes: 'Alcuni dettagli neutrali',
    placeholder: 'Facoltativo',
    outOf: 'su',
    save: 'Salva questa mattina',
    saved: 'Salvato offline',
    back: 'Indietro',
    nothingSummary: 'Niente catturato per ora',
    stress: 'Stress',
    alcohol: 'Alcol',
    caffeine_late: 'Caffeina tardiva',
    exercise: 'Esercizio',
    screen_late: 'Schermo tardivo',
    sleep_debt: 'Debito di sonno',
    unusual_schedule: 'Orario insolito',
  },
} as const;

type LocalCopy = (typeof COPY)[keyof typeof COPY];

function formatLinkedDate(dateKey: string, locale: string, monthStyle: 'short' | 'long' = 'short'): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { month: monthStyle, day: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day))
  );
}

export default function LucidMorningScreen() {
  const { content, addExperiment, state, userScope } = useLucidTrainer();
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const insets = useContext(SafeAreaInsetsContext);
  const { height } = useWindowDimensions();
  const sceneHeight = Math.min(330, Math.max(168, height * 0.38));
  const now = useLucidNow();
  const copy = COPY[content.locale];
  const params = useLocalSearchParams<{ voiceNoteId?: string | string[] }>();
  const returnedVoiceNoteId = parseLucidMorningVoiceNoteIdParam(params.voiceNoteId);
  const [captureMode, setCaptureMode] = useState<LucidDreamCaptureMode>('write');
  const [linkedVoiceNoteId, setLinkedVoiceNoteId] = useState<string | null>(null);
  const [cueOutcome, setCueOutcome] = useState<LucidNightCueOutcome | null>(null);
  const [technique, setTechnique] = useState<LucidTechnique | null>(null);
  const [preparationMinutes, setPreparationMinutes] = useState<number | null>(null);
  const [result, setResult] = useState<LucidExperimentResult | null>(null);
  const [lucidityLevel, setLucidityLevel] = useState<number | null>(null);
  const [recallLevel, setRecallLevel] = useState<number | null>(null);
  const [sleepQuality, setSleepQuality] = useState<number | null>(null);
  const [factors, setFactors] = useState<LucidPersonalFactor[]>([]);
  const [saving, setSaving] = useState(false);
  const [details, setDetails] = useState(false);
  const [error, setError] = useState<'saveFailed' | 'linkFailed' | null>(null);
  const { recallText, notes, writtenAt, restored, edit, discard } = useLucidMorningDraft({
    userScope,
    enabled: !returnedVoiceNoteId,
  });
  // Words left here on an earlier day keep that day: found again, or still open on the screen.
  const dateOf = (timestamp: number) => state && getLucidDateKeyInTimeZone(timestamp, state.preferences.timeZone);
  const writtenDate = writtenAt === null ? null : dateOf(writtenAt);
  const today = dateOf(now);
  const earlierDate = writtenDate && today && writtenDate < today ? writtenDate : null;
  const earlierAt = earlierDate ? writtenAt : null;
  const saveLocked = useRef(false);
  // Linking local audio is a separate write. A retry must reuse the saved entry.
  const committedId = useRef<string | null>(null);
  const autoLink = useMemo(
    () =>
      state
        ? resolvePreviousNightTechniqueLink(state.progress, earlierAt ?? now, state.preferences.timeZone)
        : null,
    [earlierAt, now, state]
  );
  const writing = captureMode === 'write';
  const neutral = captureMode === 'nothing_for_now';
  const trimmedRecall = recallText.trim();
  const canSave = neutral || (writing ? Boolean(trimmedRecall) : Boolean(linkedVoiceNoteId));
  const cueRelevant = state?.preferences.audioCuesEnabled && state.onboarding?.audioSafetyAccepted;
  const retryLink = error === 'linkFailed';
  const goBack = () => {
    if (saveLocked.current) return;
    if (details) setDetails(false);
    else if (retryLink) router.replace('/lucid/(tabs)/journal');
    else if (neutral) setCaptureMode('write');
    else closeLucidRoute(router, LUCID_HOME_HREF);
  };
  useEffect(() => {
    if (!returnedVoiceNoteId) return;
    let cancelled = false;
    void (async () => {
      const note = await getLucidMorningVoiceNote(userScope, returnedVoiceNoteId).catch(() => null);
      if (cancelled || !note || saveLocked.current) return;
      const nextRecall = resolveLucidMorningVoiceRecallText(note);
      setLinkedVoiceNoteId(note.id);
      setCaptureMode('speak');
      if (nextRecall) {
        edit((current) => (current.recallText.trim() ? {} : { recallText: nextRecall }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [edit, returnedVoiceNoteId, userScope]);

  const toggleFactor = (factor: LucidPersonalFactor) =>
    setFactors((items) => (items.includes(factor) ? items.filter((item) => item !== factor) : [...items, factor]));
  const selectResult = (value: LucidExperimentResult) => {
    setResult(value);
    if (value !== 'pre_lucid' && value !== 'lucid') setLucidityLevel(null);
  };
  const submissionId = useLucidSubmissionId(userScope);
  const save = async () => {
    // The synchronous guard also covers repeated taps before React re-renders,
    // a pending native confirmation and the outgoing navigation transition.
    if (!canSave || saveLocked.current) return;
    saveLocked.current = true;
    setSaving(true);
    setError(null);
    try {
      if (!committedId.current) {
        const created = await addExperiment({
          submissionId: submissionId(),
          ...(earlierAt !== null ? { occurredAt: earlierAt } : {}),
          technique: neutral ? null : technique,
          preparationMinutes: neutral ? null : preparationMinutes,
          result: neutral ? null : result,
          lucidityLevel: !neutral && (result === 'pre_lucid' || result === 'lucid') ? lucidityLevel : null,
          recallLevel: neutral ? null : recallLevel,
          sleepQuality,
          factors,
          notes: notes.trim() || undefined,
          captureMode,
          ...(trimmedRecall && !neutral ? { recallText: trimmedRecall } : {}),
          // The v1 schema requires this field. An unanswered cue is never a negative report.
          cueOutcome: cueRelevant && cueOutcome ? cueOutcome : 'indeterminate',
          ...(linkedVoiceNoteId ? { voiceCapture: 'local_note' as const } : {}),
        });
        committedId.current = created.id;
        await discard();
      }
      if (linkedVoiceNoteId) {
        await linkStoredLucidMorningVoiceNoteToExperiment(userScope, linkedVoiceNoteId, committedId.current);
      }
    } catch {
      setError(committedId.current ? 'linkFailed' : 'saveFailed');
      saveLocked.current = false;
      setSaving(false);
      return;
    }
    if (Platform.OS === 'web') {
      queueLucidMorningConfirmation(userScope, neutral ? 'neutralSaved' : 'saved');
      router.replace('/lucid/(tabs)/journal');
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert(copy.saved, content.morningReview.saveOfflineNote, [
      { text: content.chrome.common.done, onPress: () => router.replace('/lucid/(tabs)/journal') },
    ], { cancelable: false });
  };

  if (details) {
    return (
      <LucidScreen
        key="details"
        title={copy.detailsTitle}
        subtitle={copy.detailsHint}
        trailing={<LucidIconAction label={copy.back} icon="arrow-back" onPress={goBack} />}
        footer={<LucidButton label={copy.detailsDone} icon="arrow-back" onPress={goBack} testID="lucid-morning-details-done" />}
        testID="lucid-morning"
      >
        <DetailsStep
          neutral={neutral}
          copy={copy}
          content={content}
          technique={technique}
          preparationMinutes={preparationMinutes}
          result={result}
          recallLevel={recallLevel}
          lucidityLevel={lucidityLevel}
          sleepQuality={sleepQuality}
          factors={factors}
          notes={notes}
          onTechnique={setTechnique}
          onClearTechnique={() => setTechnique(null)}
          onPreparation={setPreparationMinutes}
          onClearPreparation={() => setPreparationMinutes(null)}
          onResult={selectResult}
          onClearResult={() => {
            setResult(null);
            setLucidityLevel(null);
          }}
          onRecallLevel={setRecallLevel}
          onClearRecallLevel={() => setRecallLevel(null)}
          onLucidityLevel={setLucidityLevel}
          onClearLucidityLevel={() => setLucidityLevel(null)}
          onSleepQuality={setSleepQuality}
          onClearSleepQuality={() => setSleepQuality(null)}
          onToggleFactor={toggleFactor}
          onNotesChange={(value) => edit({ notes: value })}
        />
      </LucidScreen>
    );
  }

  return (
    <LucidScreen key="capture" contentStyle={styles.edge} darkTop={lucidArtworkDepth(sceneHeight)} testID="lucid-morning">
      <View style={[styles.scene, { minHeight: sceneHeight, paddingTop: Math.max(insets?.top ?? 0, LucidSpace.lg) + LucidSpace.sm }]}>
        <Image
          source={require('@/assets/images/lucid/onboarding/onboarding-step-5.webp')}
          contentFit="cover"
          contentPosition={{ top: '13%' }}
          accessible={false}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          {...lucidArtworkShade}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
        <LucidArtworkEdge ground={palette.background} placement="scene" />
        <View style={styles.eyebrow}>
          <Ionicons name="sunny-outline" size={LucidIcon.md} color={LucidScene.accent} />
          <Text style={styles.eyebrowText}>{copy.eyebrow}</Text>
        </View>
        <LucidIconAction
          label={neutral ? copy.back : content.chrome.common.cancel}
          icon={neutral ? 'arrow-back' : 'close'}
          onPress={goBack}
        />
      </View>
      <View style={styles.body}>
        {writing ? (
          <>
            <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{copy.title}</Text>
            <RecallStep copy={copy} value={recallText} onChange={(value) => edit({ recallText: value })} editable={!saving} />
          </>
        ) : neutral ? (
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{copy.nothingSummary}</Text>
        ) : (
          <>
            <LinkedVoiceBanner copy={copy} />
            {trimmedRecall ? <Text style={[styles.transcript, { color: palette.text }]}>{trimmedRecall}</Text> : null}
          </>
        )}
        {restored || earlierDate ? (
          <View style={styles.draft}>
            <Text accessibilityLiveRegion="polite" style={[styles.bannerHint, { color: palette.textSecondary }]} testID="lucid-morning-draft-restored">
              {[
                copy.draftRestored,
                earlierDate ? copy.draftDated.replace('{date}', formatLinkedDate(earlierDate, content.locale, 'long')) : null,
              ].filter(Boolean).join(' ')}
            </Text>
            {/* The summary shows the note only once there is something to save. */}
            {!canSave && notes.trim() ? <Text style={[styles.bannerHint, { color: palette.text }]}>{notes.trim()}</Text> : null}
          </View>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={[styles.bannerHint, { color: palette.danger }]}>{copy[error]}</Text> : null}
        <LucidButton
          label={retryLink ? copy.retry : writing ? copy.saveDream : copy.save}
          icon={retryLink ? 'refresh' : 'checkmark'}
          disabled={!canSave || saving}
          disabledReason={copy.recallNeeded}
          loading={saving}
          onPress={() => void save()}
          testID="lucid-morning-save"
        />
        {writing && !trimmedRecall ? (
          <>
            <View style={styles.alternatives}>
              <View style={styles.alternative}>
                <LucidButton
                  label={copy.speak}
                  variant="secondary"
                  icon="mic-outline"
                  accessibilityHint={copy.speakHint}
                  onPress={() => router.push(LUCID_MORNING_VOICE_AUTOSTART_HREF as Href)}
                  testID="lucid-morning-speak"
                />
              </View>
              <View style={styles.alternative}>
                <LucidButton
                  label={copy.nothing}
                  variant="ghost"
                  onPress={() => { setError(null); setCaptureMode('nothing_for_now'); }}
                  testID="lucid-morning-nothing"
                />
              </View>
            </View>
            <Text style={[styles.bannerHint, { color: palette.textSecondary }]}>{copy.speakHint}</Text>
          </>
        ) : null}
        {canSave && !saving && !retryLink ? (
          <>
            {cueRelevant ? (
              <ChoiceStep
                title={copy.cue}
                choices={CUE_OUTCOMES.map((item) => ({
                  label: copy[`cue_${item}`],
                  selected: cueOutcome === item,
                  onPress: () => setCueOutcome(item),
                  testID: `lucid-morning-cue-${item}`,
                }))}
              />
            ) : null}
            <LucidButton label={copy.details} variant="ghost" icon="add" onPress={() => setDetails(true)} testID="lucid-morning-details" />
            <Summary
              copy={copy}
              content={content}
              technique={neutral ? null : technique}
              preparationMinutes={neutral ? null : preparationMinutes}
              result={neutral ? null : result}
              recallLevel={neutral ? null : recallLevel}
              lucidityLevel={neutral ? null : lucidityLevel}
              sleepQuality={sleepQuality}
              factors={factors}
              notes={notes}
            />
            {autoLink ? (
              <LinkedPracticeBanner
                copy={copy}
                locale={content.locale}
                techniqueTitle={content.programs[autoLink.technique].title}
                practiceDate={autoLink.practiceDate}
              />
            ) : null}
          </>
        ) : null}
        {/* Last, away from the save button: one press erases. */}
        {restored && !saving && !retryLink ? (
          <LucidButton
            label={copy.draftErase}
            variant="ghost"
            icon="trash-outline"
            onPress={() => edit({ recallText: '', notes: '' })}
            testID="lucid-morning-draft-erase"
          />
        ) : null}
      </View>
    </LucidScreen>
  );
}

function LinkedVoiceBanner({ copy }: { copy: LocalCopy }) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <LucidCard accent="amber" accessibilityLabel={`${copy.linkedVoice}. ${copy.linkedVoiceHint}`} testID="lucid-morning-voice-link">
      <Text style={[styles.bannerTitle, { color: palette.text }]}>{copy.linkedVoice}</Text>
      <Text style={[styles.bannerHint, { color: palette.textSecondary }]}>{copy.linkedVoiceHint}</Text>
    </LucidCard>
  );
}

function LinkedPracticeBanner({
  copy,
  locale,
  techniqueTitle,
  practiceDate,
}: {
  copy: LocalCopy;
  locale: string;
  techniqueTitle: string;
  practiceDate: string;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <LucidCard accent="amber" accessibilityLabel={`${copy.linkedPractice}: ${techniqueTitle} · ${formatLinkedDate(practiceDate, locale)}. ${copy.linkedPracticeHint}`} testID="lucid-morning-auto-link">
      <Text style={[styles.bannerTitle, { color: palette.text }]}>
        {`${copy.linkedPractice}: ${techniqueTitle} · ${formatLinkedDate(practiceDate, locale)}`}
      </Text>
      <Text style={[styles.bannerHint, { color: palette.textSecondary }]}>{copy.linkedPracticeHint}</Text>
    </LucidCard>
  );
}

function ChoiceStep({
  title, choices, unsetLabel, onClear, unsetTestID,
}: {
  title: string;
  choices: { label: string; selected: boolean; onPress: () => void; testID?: string }[];
  unsetLabel?: string;
  onClear?: () => void;
  unsetTestID?: string;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <View style={styles.group}>
      <View style={styles.prompt}>
        <Text accessibilityRole="header" style={[styles.promptTitle, { color: palette.text }]}>{title}</Text>
        {unsetLabel && onClear && choices.some(choice => choice.selected) ? (
          <UnsetControl label={unsetLabel} fieldTitle={title} onPress={onClear} testID={unsetTestID} />
        ) : null}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.factorList}>
        {choices.map((choice) => <SelectChip key={choice.testID ?? choice.label} {...choice} />)}
      </View>
    </View>
  );
}

function RecallStep({
  copy, value, onChange, editable,
}: {
  copy: LocalCopy;
  value: string;
  onChange: (value: string) => void;
  editable: boolean;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <View style={[styles.paper, { backgroundColor: palette.surface, borderColor: palette.borderInteractive }]}>
      <View style={styles.eyebrow}>
        <Ionicons name="pencil-outline" size={LucidIcon.sm} color={palette.accent} />
        <Text style={[styles.bannerTitle, { color: palette.accent }]}>{copy.fragment}</Text>
      </View>
      <TextInput
        accessibilityLabel={copy.recallTitle}
        editable={editable}
        multiline
        maxLength={4000}
        onChangeText={onChange}
        placeholder={copy.recallPlaceholder}
        placeholderTextColor={palette.textMuted}
        style={[styles.recall, styles.transcript, { color: palette.text }]}
        testID="lucid-morning-recall-text"
        textAlignVertical="top"
        value={value}
      />
    </View>
  );
}

function DetailsStep({
  neutral,
  copy,
  content,
  technique,
  preparationMinutes,
  result,
  recallLevel,
  lucidityLevel,
  sleepQuality,
  factors,
  notes,
  onTechnique,
  onClearTechnique,
  onPreparation,
  onClearPreparation,
  onResult,
  onClearResult,
  onRecallLevel,
  onClearRecallLevel,
  onLucidityLevel,
  onClearLucidityLevel,
  onSleepQuality,
  onClearSleepQuality,
  onToggleFactor,
  onNotesChange,
}: {
  neutral: boolean;
  copy: LocalCopy;
  content: ReturnType<typeof useLucidTrainer>['content'];
  technique: LucidTechnique | null;
  preparationMinutes: number | null;
  result: LucidExperimentResult | null;
  recallLevel: number | null;
  lucidityLevel: number | null;
  sleepQuality: number | null;
  factors: LucidPersonalFactor[];
  notes: string;
  onTechnique: (value: LucidTechnique) => void;
  onClearTechnique: () => void;
  onPreparation: (value: number) => void;
  onClearPreparation: () => void;
  onResult: (value: LucidExperimentResult) => void;
  onClearResult: () => void;
  onRecallLevel: (value: number) => void;
  onClearRecallLevel: () => void;
  onLucidityLevel: (value: number) => void;
  onClearLucidityLevel: () => void;
  onSleepQuality: (value: number) => void;
  onClearSleepQuality: () => void;
  onToggleFactor: (factor: LucidPersonalFactor) => void;
  onNotesChange: (notes: string) => void;
}) {
  return (
    <View style={styles.step}>
      {!neutral ? (
        <>
          <ChoiceStep
            title={copy.technique}
            unsetLabel={copy.unset}
            onClear={onClearTechnique}
            unsetTestID="lucid-morning-unset-technique"
            choices={(['mild', 'ssild', 'wbtb'] as const).map((item) => ({
              label: content.programs[item].title,
              selected: technique === item,
              onPress: () => onTechnique(item),
            }))}
          />
          <ChoiceStep
            title={copy.prep}
            unsetLabel={copy.unset}
            onClear={onClearPreparation}
            unsetTestID="lucid-morning-unset-preparation"
            choices={[0, 5, 10, 20, 30].map((value) => ({
              label: `${value} ${copy.minutes}`,
              selected: preparationMinutes === value,
              onPress: () => onPreparation(value),
            }))}
          />
          <ChoiceStep
            title={copy.result}
            unsetLabel={copy.unset}
            onClear={onClearResult}
            unsetTestID="lucid-morning-unset-result"
            choices={(['none', 'pre_lucid', 'lucid'] as const).map((item) => ({
              label: copy[item],
              selected: result === item,
              onPress: () => onResult(item),
            }))}
          />
          <Score title={copy.recall} outOf={copy.outOf} unsetLabel={copy.unset} value={recallLevel} onChange={onRecallLevel} onClear={onClearRecallLevel} />
          {result === 'pre_lucid' || result === 'lucid' ? (
            <Score title={copy.lucidity} outOf={copy.outOf} unsetLabel={copy.unset} value={lucidityLevel} onChange={onLucidityLevel} onClear={onClearLucidityLevel} />
          ) : null}
        </>
      ) : null}
      <Score title={copy.sleep} outOf={copy.outOf} unsetLabel={copy.unset} value={sleepQuality} onChange={onSleepQuality} onClear={onClearSleepQuality} />
      <ContextStep copy={copy} factors={factors} notes={notes} onNotesChange={onNotesChange} onToggleFactor={onToggleFactor} />
    </View>
  );
}

function ContextStep({ copy, factors, notes, onNotesChange, onToggleFactor }: { copy: LocalCopy; factors: LucidPersonalFactor[]; notes: string; onNotesChange: (notes: string) => void; onToggleFactor: (factor: LucidPersonalFactor) => void }) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <View style={styles.group}>
      <View style={styles.prompt}>
        <Text accessibilityRole="header" style={[styles.promptTitle, { color: palette.text }]}>{copy.factors}</Text>
      </View>
      <View style={styles.factorList}>
        {FACTORS.map((factor) => (
          <SelectChip key={factor} role="checkbox" label={copy[factor]} selected={factors.includes(factor)} onPress={() => onToggleFactor(factor)} />
        ))}
      </View>
      <Text style={[styles.fieldTitle, { color: palette.text }]}>{copy.notes}</Text>
      <TextInput
        accessibilityLabel={copy.notes}
        multiline
        maxLength={4000}
        onChangeText={onNotesChange}
        placeholder={copy.placeholder}
        placeholderTextColor={palette.textMuted}
        style={[styles.notes, { backgroundColor: palette.surface, borderColor: palette.borderInteractive, color: palette.text }]}
        textAlignVertical="top"
        value={notes}
      />
    </View>
  );
}

function Summary({
  copy,
  content,
  technique,
  preparationMinutes,
  result,
  recallLevel,
  lucidityLevel,
  sleepQuality,
  factors,
  notes,
}: {
  copy: LocalCopy;
  content: ReturnType<typeof useLucidTrainer>['content'];
  technique: LucidTechnique | null;
  preparationMinutes: number | null;
  result: LucidExperimentResult | null;
  recallLevel: number | null;
  lucidityLevel: number | null;
  sleepQuality: number | null;
  factors: LucidPersonalFactor[];
  notes: string;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const rows: [string, string][] = [];
  if (technique) rows.push([copy.technique, content.programs[technique].title]);
  if (preparationMinutes !== null) rows.push([copy.prep, `${preparationMinutes} ${copy.minutes}`]);
  if (result) rows.push([copy.result, copy[result]]);
  if (recallLevel !== null) rows.push([copy.recall, `${recallLevel} / 5`]);
  if ((result === 'pre_lucid' || result === 'lucid') && lucidityLevel !== null) {
    rows.push([copy.lucidity, `${lucidityLevel} / 5`]);
  }
  if (sleepQuality !== null) rows.push([copy.sleep, `${sleepQuality} / 5`]);
  if (!rows.length && !factors.length && !notes.trim()) return null;
  return (
    <LucidCard accent="amber">
      {rows.map(([label, value]) => (
        <View key={label} style={[styles.summaryRow, { borderBottomColor: palette.border }]}>
          <Text style={[styles.summaryLabel, { color: palette.textSecondary }]}>{label}</Text>
          <Text style={[styles.summaryValue, { color: palette.text }]}>{value}</Text>
        </View>
      ))}
      {factors.length || notes.trim() ? (
        <View style={styles.summaryContext}>
          {factors.length ? (
            <Text style={[styles.summaryNote, { color: palette.textSecondary }]}>
              {factors.map((factor) => copy[factor]).join(' · ')}
            </Text>
          ) : null}
          {notes.trim() ? <Text style={[styles.summaryNote, { color: palette.textSecondary }]}>{notes.trim()}</Text> : null}
        </View>
      ) : null}
    </LucidCard>
  );
}

function UnsetControl({
  label,
  fieldTitle,
  onPress,
  testID,
}: {
  label: string;
  fieldTitle: string;
  onPress: () => void;
  testID?: string;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${fieldTitle}`}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.unset, { opacity: pressed ? LucidPress.opacity : 1, borderColor: palette.borderInteractive }]}
    >
      <Ionicons name="close-circle-outline" size={LucidIcon.md} color={palette.textSecondary} />
    </Pressable>
  );
}

function SelectChip({ label, selected, onPress, testID, role = 'radio' }: { testID?: string; label: string; selected: boolean; onPress: () => void; role?: 'radio' | 'checkbox' }) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <Pressable
      accessibilityRole={role}
      testID={testID}
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? palette.accentSoft : palette.surfaceRaised,
          borderColor: selected ? palette.accent : palette.borderInteractive,
          opacity: pressed ? LucidPress.opacity : 1,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: selected ? palette.accentOn : palette.textSecondary }]}>{label}</Text>
    </Pressable>
  );
}

function Score({
  title,
  outOf,
  unsetLabel,
  value,
  onChange,
  onClear,
}: {
  title: string;
  outOf: string;
  unsetLabel: string;
  value: number | null;
  onChange: (value: number) => void;
  onClear: () => void;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const { fontScale, width } = useWindowDimensions();
  const compact = width < 380 || fontScale >= 1.3;
  return (
    <View style={styles.group}>
      <View style={styles.prompt}>
        <Text accessibilityRole="header" style={[styles.promptTitle, { color: palette.text }]}>{title}</Text>
        {value !== null ? <UnsetControl label={unsetLabel} fieldTitle={title} onPress={onClear} /> : null}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={[styles.scoreRow, compact && styles.scoreRowCompact]}>
        {[0, 1, 2, 3, 4, 5].map((score) => (
          <Pressable
            key={score}
            accessibilityRole="radio"
            accessibilityLabel={`${title}, ${score} ${outOf} 5`}
            accessibilityState={{ checked: score === value, selected: score === value }}
            onPress={() => onChange(score)}
            style={({ pressed }) => [
              styles.score,
              compact && styles.scoreCompact,
              { backgroundColor: score === value ? palette.accent : palette.surfaceRaised, opacity: pressed ? LucidPress.opacity : 1 },
            ]}
          >
            <Text style={[styles.scoreText, { color: score === value ? palette.onAccent : palette.textSecondary }]}>{score}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { paddingHorizontal: 0, paddingTop: 0, gap: 0 },
  scene: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingHorizontal: LucidSpace.gutter },
  eyebrow: { alignItems: 'center', flexDirection: 'row', gap: LucidSpace.sm },
  eyebrowText: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.overline[0], lineHeight: LucidType.overline[1], letterSpacing: 1.6, textTransform: 'uppercase', color: LucidScene.text, paddingVertical: LucidSpace.md },
  body: { paddingHorizontal: LucidSpace.gutter, gap: LucidSpace.lg },
  draft: { gap: LucidSpace.sm },
  title: { fontFamily: 'Fraunces_400Regular', fontSize: LucidType.display[0], lineHeight: LucidType.display[1] },
  paper: { borderWidth: 1, borderRadius: LucidRadius.xl, padding: LucidSpace.lg, gap: LucidSpace.sm },
  recall: { minHeight: 100, padding: 0 },
  transcript: { fontFamily: 'Outfit_400Regular', fontSize: LucidType.body[0], lineHeight: LucidType.body[1] },
  alternatives: { flexDirection: 'row', flexWrap: 'wrap', gap: LucidSpace.sm },
  alternative: { flexGrow: 1, flexBasis: 132 },
  step: { gap: LucidSpace.xl },
  group: { gap: LucidSpace.sm },
  prompt: { alignItems: 'center', flexDirection: 'row', gap: LucidSpace.sm },
  promptTitle: { flex: 1, fontFamily: 'Outfit_700Bold', fontSize: LucidType.body[0], lineHeight: LucidType.body[1] },
  factorList: { flexDirection: 'row', flexWrap: 'wrap', gap: LucidSpace.sm },
  fieldTitle: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.body[0], lineHeight: LucidType.body[1] },
  chip: { minHeight: 44, justifyContent: 'center', borderRadius: LucidRadius.md, borderWidth: 1, paddingHorizontal: LucidSpace.md, paddingVertical: LucidSpace.sm },
  chipText: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.overline[0], lineHeight: LucidType.overline[1] },
  scoreRow: { flexDirection: 'row', gap: LucidSpace.sm },
  scoreRowCompact: { flexWrap: 'wrap' },
  score: { flex: 1, minWidth: 44, minHeight: 52, borderRadius: LucidRadius.lg, alignItems: 'center', justifyContent: 'center' },
  scoreCompact: { flexBasis: '30%' },
  scoreText: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.body[0], lineHeight: LucidType.body[1] },
  unset: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  notes: { minHeight: 120, borderRadius: LucidRadius.lg, borderWidth: 1, padding: LucidSpace.lg, fontFamily: 'Outfit_400Regular', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1] },
  bannerTitle: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1] },
  bannerHint: { fontFamily: 'Outfit_400Regular', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: LucidSpace.md, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: LucidSpace.sm },
  summaryLabel: { flex: 1, fontFamily: 'Outfit_500Medium', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] },
  summaryValue: { flex: 1, fontFamily: 'Outfit_700Bold', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1], textAlign: 'right' },
  summaryContext: { gap: LucidSpace.sm },
  summaryNote: { fontFamily: 'Outfit_400Regular', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] },
});
