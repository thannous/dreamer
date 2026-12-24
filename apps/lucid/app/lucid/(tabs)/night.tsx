import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Alert, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { lucidArtworkDepth } from '@/apps/lucid/core/ui/LucidArtworkEdge';
import {
  LucidNightSanctuary,
  shouldUseLucidNightReflow,
} from '@/apps/lucid/core/ui/LucidNightSanctuary';
import {
  LUCID_TAB_BAR_INSET,
  LucidButton,
  LucidScreen,
  LucidToggleRow,
} from '@/apps/lucid/core/ui/LucidUI';
import { getLucidPalette, LucidIcon, LucidPress, LucidRadius, LucidSpace, LucidType } from '@/apps/lucid/core/theme';
import { lucidScheduleKey } from '@/apps/lucid/core/lib/personalization';
import { useLucidTrainer } from '@/apps/lucid/core/context/LucidTrainerContext';
import { nightProtectionCopy } from '@/apps/lucid/core/ui/nightCopy';
import { useTheme } from '@/shared/design/ThemeContext';
import { useLucidNightAudio, type LucidNightRemaining } from '@/apps/lucid/core/hooks/useLucidNightAudio';
import { useLucidNow } from '@/apps/lucid/core/hooks/useLucidNow';
import { useSleepSoundPlayer } from '@/shared/sleep-sounds/useSleepSoundPlayer';
import {
  getLucidNightCueOffsets,
  MAX_LUCID_NIGHT_VOLUME,
  resolveLucidNightCueCalibration,
  resolveLucidNightWindow,
  type LucidNightTimerChoice,
} from '@/apps/lucid/core/lib/audio';
import {
  canUseLucidNightSignals,
  evaluateLucidSafetyPolicyFromState,
} from '@/apps/lucid/core/lib/safety';
import { getSleepSoundCopy } from '@/shared/sleep-sounds/copy';
import { DEFAULT_SLEEP_SOUND_ID, SLEEP_SOUNDS, type SleepSoundId } from '@/shared/sleep-sounds/catalog';

const NIGHT_SANCTUARY = require('@/assets/images/lucid/night-ritual-sanctuary.webp');

const SOUND_ICONS = {
  rain: 'rainy',
  ocean: 'water',
  'brown-noise': 'pulse',
} as const;

const VOLUME_OPTIONS = [0.1, 0.15, 0.2, 0.25, 0.3] as const;
const TIMER_OPTIONS = ['wake', 240, 360, 480] as const;

const COPY = {
  en: {
    eyebrow: 'Before sleep',
    title: 'Set a quiet intention',
    subtitle: 'Night signals are optional. Your sleep matters more than any technique.',
    sleepWindow: 'Sleep window',
    bedtime: 'Bedtime',
    wakeTime: 'Wake time',
    library: 'Falling-asleep ambience',
    rain: 'Soft rain',
    ocean: 'Ocean pulse',
    'brown-noise': 'Brown noise',
    ambiencePlay: 'Play ambience',
    ambiencePause: 'Pause ambience',
    ambienceStop: 'Stop ambience',
    ambienceHint: 'Local rain, ocean or brown noise for 30 minutes. It does not need night-signal permission.',
    volume: 'Prudent TLR volume',
    timer: 'Night window',
    hours: 'hours',
    cueSection: 'Experimental TLR cue',
    preview: 'Preview 1.2-second cue',
    start: 'Start night signals',
    stop: 'Stop signals',
    active: 'Signals active',
    next: 'TLR is experimental. A short chime may play in the last hours of the night. It cannot detect REM in real time or guarantee a REM phase.',
    train: 'Learn the chime before sleep',
    trainHint: 'The chime works as a cue only if your mind already knows it.',
    planned: 'Planned around',
    durationTooShort: 'This duration would place the cues in your first sleep. Choose your wake time or a longer duration.',
    wakeTooClose: 'Your usual wake time is too close for a cue. Rest, or choose a duration in the optional settings.',
    reduced: 'After one signal wake, tonight stays at two very-low cues.',
    suspended: 'After two signal wakes in the last seven check-ins, TLR stays paused.',
    speaker: 'Use the phone speaker at a low volume. Do not sleep with headphones.',
    systemVolume: 'The cue is a fixed 1.2-second chime, capped at 30%. Night notifications also follow the device notification volume.',
    cueTitle: 'Noctalia Lucid',
    cueBody: 'A gentle reality cue. Notice your surroundings.',
    fragile: 'My sleep feels fragile tonight',
    hearing: 'I have a hearing concern',
    route: 'I will use the phone speaker',
    safety: 'Audio safety',
    prep: 'Tonight’s preparation',
    morning: 'Open morning review',
    needs: 'Still required:',
    needAck: 'accept audio safety',
    accept: 'I accept the night audio safety rules',
    needSpeaker: 'phone speaker',
    failed: 'Night notifications or audio are unavailable on this device.',
    remaining: 'remaining',
    signals: 'Optional settings',
    hideSignals: 'Hide ambience and experimental cue',
    showSignals: 'Show ambience and experimental cue',
  },
  fr: {
    eyebrow: 'Avant le sommeil',
    title: 'Posez une intention calme',
    subtitle: 'Les signaux nocturnes sont facultatifs. Votre sommeil passe avant toute technique.',
    sleepWindow: 'Fenêtre de sommeil',
    bedtime: 'Coucher',
    wakeTime: 'Réveil',
    library: 'Ambiance d’endormissement',
    rain: 'Pluie douce',
    ocean: 'Pulsation océan',
    'brown-noise': 'Bruit brun',
    ambiencePlay: 'Lancer l’ambiance',
    ambiencePause: 'Mettre l’ambiance en pause',
    ambienceStop: 'Arrêter l’ambiance',
    ambienceHint: 'Pluie, océan ou bruit brun en local pendant 30 minutes. Aucune permission de signal nocturne n’est requise.',
    volume: 'Volume TLR prudent',
    timer: 'Fenêtre nocturne',
    hours: 'heures',
    cueSection: 'Signal TLR expérimental',
    preview: 'Aperçu du signal de 1,2 s',
    start: 'Démarrer les signaux',
    stop: 'Arrêter les signaux',
    active: 'Signaux actifs',
    next: 'Le TLR est expérimental. Un court carillon peut retentir dans les dernières heures de la nuit. Il ne détecte pas le REM en temps réel et ne garantit aucune phase REM.',
    train: 'Apprendre le carillon avant de dormir',
    trainHint: 'Le carillon ne peut servir de signal que si votre esprit le connaît déjà.',
    planned: 'Prévus vers',
    durationTooShort: 'Cette durée placerait les signaux dans votre premier sommeil. Choisissez votre heure de réveil ou une durée plus longue.',
    wakeTooClose: 'Votre heure habituelle de réveil est trop proche pour un signal. Reposez-vous, ou choisissez une durée dans les réglages facultatifs.',
    reduced: 'Après un réveil lié au signal, la nuit reste à deux signaux très faibles.',
    suspended: 'Après deux réveils liés au signal dans les sept derniers bilans, le TLR reste en pause.',
    speaker: 'Utilisez le haut-parleur du téléphone à faible volume. Ne dormez pas avec un casque.',
    systemVolume: 'Le signal est un carillon fixe de 1,2 s, plafonné à 30 %. Les notifications nocturnes suivent aussi le volume système.',
    cueTitle: 'Noctalia Lucid',
    cueBody: 'Signal de réalité doux. Observez votre environnement.',
    fragile: 'Mon sommeil semble fragile ce soir',
    hearing: 'J’ai une fragilité auditive',
    route: 'J’utiliserai le haut-parleur du téléphone',
    safety: 'Sécurité audio',
    prep: 'Préparation de ce soir',
    morning: 'Ouvrir le bilan du matin',
    needs: 'Encore nécessaire :',
    needAck: 'accepter la sécurité audio',
    accept: 'J’accepte les règles de sécurité audio nocturne',
    needSpeaker: 'haut-parleur du téléphone',
    failed: 'Les notifications nocturnes ou l’audio sont indisponibles sur cet appareil.',
    remaining: 'restantes',
    signals: 'Réglages facultatifs',
    hideSignals: 'Masquer ambiance et signal expérimental',
    showSignals: 'Afficher ambiance et signal expérimental',
  },
  es: {
    eyebrow: 'Antes de dormir',
    title: 'Fija una intención tranquila',
    subtitle: 'Las señales nocturnas son opcionales. Tu sueño importa más que cualquier técnica.',
    sleepWindow: 'Horario de sueño',
    bedtime: 'Dormir',
    wakeTime: 'Despertar',
    library: 'Ambiente para conciliar el sueño',
    rain: 'Lluvia suave',
    ocean: 'Pulso oceánico',
    'brown-noise': 'Ruido marrón',
    ambiencePlay: 'Reproducir ambiente',
    ambiencePause: 'Pausar ambiente',
    ambienceStop: 'Detener ambiente',
    ambienceHint: 'Lluvia, océano o ruido marrón local durante 30 minutos. No requiere permiso de señales nocturnas.',
    volume: 'Volumen TLR prudente',
    timer: 'Ventana nocturna',
    hours: 'horas',
    cueSection: 'Señal TLR experimental',
    preview: 'Vista previa de 1,2 s',
    start: 'Iniciar señales',
    stop: 'Detener señales',
    active: 'Señales activas',
    next: 'El TLR es experimental. Un carillón breve puede sonar en las últimas horas de la noche. No detecta el REM en tiempo real ni garantiza una fase REM.',
    train: 'Aprender el carillón antes de dormir',
    trainHint: 'El carillón solo puede servir de señal si tu mente ya lo conoce.',
    planned: 'Previstas hacia las',
    durationTooShort: 'Esta duración pondría las señales en tu primer sueño. Elige tu hora de despertar o una duración más larga.',
    wakeTooClose: 'Tu hora habitual de despertar está demasiado cerca para una señal. Descansa o elige una duración en los ajustes opcionales.',
    reduced: 'Tras un despertar por la señal, esta noche se queda en dos señales muy bajas.',
    suspended: 'Tras dos despertares por la señal en las últimas siete revisiones, el TLR permanece en pausa.',
    speaker: 'Usa el altavoz del teléfono a bajo volumen. No duermas con auriculares.',
    systemVolume: 'La señal es un carillón fijo de 1,2 s, limitado al 30 %. Las notificaciones también siguen el volumen del sistema.',
    cueTitle: 'Noctalia Lucid',
    cueBody: 'Señal de realidad suave. Observa tu entorno.',
    fragile: 'Mi sueño está frágil esta noche',
    hearing: 'Tengo una preocupación auditiva',
    route: 'Usaré el altavoz del teléfono',
    safety: 'Seguridad de audio',
    prep: 'Preparación de esta noche',
    morning: 'Abrir revisión matinal',
    needs: 'Aún necesario:',
    needAck: 'aceptar la seguridad de audio',
    accept: 'Acepto las reglas de seguridad de audio nocturno',
    needSpeaker: 'altavoz del teléfono',
    failed: 'Las notificaciones nocturnas o el audio no están disponibles.',
    remaining: 'restantes',
    signals: 'Ajustes opcionales',
    hideSignals: 'Ocultar ambiente y señal experimental',
    showSignals: 'Mostrar ambiente y señal experimental',
  },
  de: {
    eyebrow: 'Vor dem Schlaf',
    title: 'Eine ruhige Absicht setzen',
    subtitle: 'Nachtsignale sind optional. Schlaf ist wichtiger als jede Technik.',
    sleepWindow: 'Schlaffenster',
    bedtime: 'Schlafen',
    wakeTime: 'Aufwachen',
    library: 'Einschlafatmosphäre',
    rain: 'Sanfter Regen',
    ocean: 'Meeresimpuls',
    'brown-noise': 'Braunes Rauschen',
    ambiencePlay: 'Atmosphäre starten',
    ambiencePause: 'Atmosphäre pausieren',
    ambienceStop: 'Atmosphäre stoppen',
    ambienceHint: 'Lokaler Regen, Ozean oder braunes Rauschen für 30 Minuten. Keine Nachtsignal-Erlaubnis nötig.',
    volume: 'Vorsichtige TLR-Lautstärke',
    timer: 'Nachtfenster',
    hours: 'Stunden',
    cueSection: 'Experimentelles TLR-Signal',
    preview: '1,2-Sekunden-Signal anhören',
    start: 'Nachtsignale starten',
    stop: 'Signale stoppen',
    active: 'Signale aktiv',
    next: 'TLR ist experimentell. Ein kurzes Glockenspiel kann in den letzten Stunden der Nacht ertönen. Es erkennt REM nicht in Echtzeit und garantiert keine REM-Phase.',
    train: 'Das Glockenspiel vor dem Schlaf lernen',
    trainHint: 'Das Glockenspiel kann nur als Signal dienen, wenn dein Geist es schon kennt.',
    planned: 'Geplant gegen',
    durationTooShort: 'Mit dieser Dauer lägen die Signale in deinem ersten Schlaf. Wähle deine Aufwachzeit oder eine längere Dauer.',
    wakeTooClose: 'Deine übliche Aufwachzeit ist für ein Signal zu nah. Ruh dich aus oder wähle in den optionalen Einstellungen eine Dauer.',
    reduced: 'Nach einem Signalweck bleibt die Nacht bei zwei sehr leisen Signalen.',
    suspended: 'Nach zwei Signalwecks in den letzten sieben Check-ins bleibt TLR pausiert.',
    speaker: 'Nutze den Telefonlautsprecher leise. Schlafe nicht mit Kopfhörern.',
    systemVolume: 'Das Signal ist ein festes Glockenspiel von 1,2 Sekunden, begrenzt auf 30 %. Nachtsignale folgen auch der Systemlautstärke.',
    cueTitle: 'Noctalia Lucid',
    cueBody: 'Sanftes Realitätssignal. Nimm deine Umgebung wahr.',
    fragile: 'Mein Schlaf ist heute fragil',
    hearing: 'Ich habe Hörbedenken',
    route: 'Ich nutze den Telefonlautsprecher',
    safety: 'Audiosicherheit',
    prep: 'Vorbereitung heute',
    morning: 'Morgenrückblick öffnen',
    needs: 'Noch nötig:',
    needAck: 'Audio-Sicherheit bestätigen',
    accept: 'Ich akzeptiere die Regeln zur Nacht-Audiosicherheit',
    needSpeaker: 'Telefonlautsprecher',
    failed: 'Nachtsignale oder Audio sind auf diesem Gerät nicht verfügbar.',
    remaining: 'verbleibend',
    signals: 'Optionale Einstellungen',
    hideSignals: 'Atmosphäre und experimentelles Signal ausblenden',
    showSignals: 'Atmosphäre und experimentelles Signal anzeigen',
  },
  it: {
    eyebrow: 'Prima di dormire',
    title: 'Imposta un’intenzione calma',
    subtitle: 'I segnali notturni sono facoltativi. Il sonno conta più di ogni tecnica.',
    sleepWindow: 'Finestra di sonno',
    bedtime: 'Dormire',
    wakeTime: 'Risveglio',
    library: 'Ambiente per addormentarsi',
    rain: 'Pioggia lieve',
    ocean: 'Impulso oceanico',
    'brown-noise': 'Rumore marrone',
    ambiencePlay: 'Avvia ambiente',
    ambiencePause: 'Metti in pausa l’ambiente',
    ambienceStop: 'Ferma ambiente',
    ambienceHint: 'Pioggia, oceano o rumore marrone in locale per 30 minuti. Non serve il permesso dei segnali notturni.',
    volume: 'Volume TLR prudente',
    timer: 'Finestra notturna',
    hours: 'ore',
    cueSection: 'Segnale TLR sperimentale',
    preview: 'Anteprima del segnale da 1,2 s',
    start: 'Avvia segnali',
    stop: 'Ferma segnali',
    active: 'Segnali attivi',
    next: 'Il TLR è sperimentale. Un breve carillon può suonare nelle ultime ore della notte. Non rileva il REM in tempo reale e non garantisce una fase REM.',
    train: 'Impara il carillon prima di dormire',
    trainHint: 'Il carillon può fare da segnale solo se la tua mente lo conosce già.',
    planned: 'Previsti verso le',
    durationTooShort: 'Con questa durata i segnali cadrebbero nel primo sonno. Scegli l’ora del risveglio o una durata più lunga.',
    wakeTooClose: 'Il tuo orario abituale di risveglio è troppo vicino per un segnale. Riposa, oppure scegli una durata nelle impostazioni facoltative.',
    reduced: 'Dopo un risveglio da segnale, la notte resta a due segnali molto deboli.',
    suspended: 'Dopo due risvegli da segnale negli ultimi sette bilanci, il TLR resta in pausa.',
    speaker: 'Usa l’altoparlante del telefono a volume basso. Non dormire con cuffie.',
    systemVolume: 'Il segnale è un carillon fisso di 1,2 s, limitato al 30 %. Le notifiche seguono anche il volume di sistema.',
    cueTitle: 'Noctalia Lucid',
    cueBody: 'Segnale di realtà delicato. Osserva l’ambiente.',
    fragile: 'Il mio sonno è fragile stasera',
    hearing: 'Ho una sensibilità uditiva',
    route: 'Userò l’altoparlante del telefono',
    safety: 'Sicurezza audio',
    prep: 'Preparazione di stasera',
    morning: 'Apri bilancio mattutino',
    needs: 'Ancora necessario:',
    needAck: 'accettare la sicurezza audio',
    accept: 'Accetto le regole di sicurezza audio notturna',
    needSpeaker: 'altoparlante del telefono',
    failed: 'Le notifiche notturne o l’audio non sono disponibili.',
    remaining: 'rimanenti',
    signals: 'Impostazioni facoltative',
    hideSignals: 'Nascondi ambiente e segnale sperimentale',
    showSignals: 'Mostra ambiente e segnale sperimentale',
  },
} as const;

const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 3600)}h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}m`;

/* The only subscriber to the night tick: the gradient, the sound cards, the volume levels and the switches must not repaint every 15 seconds. */
function NightCountdown({
  remaining,
  suffix,
  color,
}: {
  remaining: LucidNightRemaining;
  suffix: string;
  color: string;
}) {
  const seconds = useSyncExternalStore(remaining.subscribe, remaining.getSnapshot, remaining.getSnapshot);
  return <Text style={[styles.body, { color }]}>{`${formatTime(seconds)} ${suffix}`}</Text>;
}

function SleepWindowArc({
  accent,
  accentSoft,
  amber,
  amberSoft,
  bedtime,
  bedtimeLabel,
  border,
  reflow,
  text,
  textSecondary,
  title,
  wakeLabel,
  wakeTime,
}: {
  accent: string;
  accentSoft: string;
  amber: string;
  amberSoft: string;
  bedtime: string;
  bedtimeLabel: string;
  border: string;
  reflow: boolean;
  text: string;
  textSecondary: string;
  title: string;
  wakeLabel: string;
  wakeTime: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${bedtimeLabel}: ${bedtime}. ${wakeLabel}: ${wakeTime}.`}
      accessibilityRole="summary"
      style={[styles.sleepWindow, reflow && styles.sleepWindowReflow]}
      testID="lucid-night-sleep-window"
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.sleepWindowVisual}
      >
        <View style={[styles.sleepEndpoint, reflow && styles.sleepEndpointReflow]}>
          <View style={[styles.sleepEndpointIcon, { backgroundColor: accentSoft }]}>
            <Ionicons color={accent} name="moon-outline" size={LucidIcon.md} />
          </View>
          <Text style={[styles.sleepEndpointLabel, { color: textSecondary }]}>{bedtimeLabel}</Text>
          <Text style={[styles.sleepEndpointTime, { color: text }]}>{bedtime}</Text>
        </View>

        <View style={[styles.sleepArcTrack, reflow && styles.sleepArcTrackReflow]}>
          <View style={[styles.sleepArcLine, { borderTopColor: border }]} />
          <View style={[styles.sleepArcPoint, { backgroundColor: accent }]} />
        </View>

        <View style={[styles.sleepEndpoint, reflow && styles.sleepEndpointReflow]}>
          <View
            style={[
              styles.sleepEndpointIcon,
              styles.sleepDawn,
              { backgroundColor: amberSoft, shadowColor: amber },
            ]}
          >
            <Ionicons color={amber} name="sunny-outline" size={LucidIcon.md} />
          </View>
          <Text style={[styles.sleepEndpointLabel, { color: textSecondary }]}>{wakeLabel}</Text>
          <Text style={[styles.sleepEndpointTime, { color: text }]}>{wakeTime}</Text>
        </View>
      </View>
    </View>
  );
}

export default function LucidNightScreen() {
  const { fontScale, width } = useWindowDimensions();
  const reflow = shouldUseLucidNightReflow(width, fontScale);
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const { state, content, updateAudioSafetyConsent, updateNightProtection, updatePreferences } = useLucidTrainer();
  const copy = COPY[content.locale];
  const protectionCopy = nightProtectionCopy[content.locale];
  const ambienceCopy = getSleepSoundCopy(content.locale);
  const [heroHeight, setHeroHeight] = useState<number>();
  const [soundId, setSoundId] = useState<SleepSoundId>(DEFAULT_SLEEP_SOUND_ID);
  const now = useLucidNow();
  const [timerChoice, setTimerChoice] = useState<LucidNightTimerChoice>('wake');
  const sleepSchedule = state!.onboarding.sleepSchedule;
  const nightWindow = resolveLucidNightWindow(timerChoice, now, sleepSchedule);
  const [speaker, setSpeaker] = useState(false);
  const [savingConcern, setSavingConcern] = useState<'sleepIsFragile' | 'hearingConcern' | null>(null);
  const [protectionError, setProtectionError] = useState(false);
  const [showSignals, setSignalsOpen] = useState(false);
  const volume = Math.min(MAX_LUCID_NIGHT_VOLUME, state!.preferences.audioVolume);
  const experiments = state!.experiments;
  const selectedAmbience = SLEEP_SOUNDS.find((sound) => sound.id === soundId) ?? SLEEP_SOUNDS[0];
  const ambience = useSleepSoundPlayer({
    sound: selectedAmbience,
    durationMinutes: 30,
    title: copy[selectedAmbience.id],
    albumTitle: copy.library,
  });
  const ambienceNeedsRetry =
    ambience.error === 'download_failed' || ambience.error === 'playback_interrupted';
  const ambienceErrorMessage =
    ambience.error === 'download_failed'
      ? ambienceCopy.downloadError
      : ambience.error === 'playback_interrupted'
        ? ambienceCopy.interruptedError
        : ambienceCopy.error;
  // Block immediately on a new concern. Removing a restriction takes effect
  // only after the local write has succeeded.
  const saveConcern = async (field: 'sleepIsFragile' | 'hearingConcern', enabled: boolean) => {
    if (savingConcern) return;
    setSavingConcern(field);
    setProtectionError(false);
    try {
      await updateNightProtection(field, enabled);
    } catch {
      setProtectionError(true);
    }
    setSavingConcern(null);
  };
  const policy = useMemo(() => evaluateLucidSafetyPolicyFromState(state, {
    sleepIsFragile: savingConcern === 'sleepIsFragile',
    hearingConcern: savingConcern === 'hearingConcern',
  }), [savingConcern, state]);
  const habitual = state!.onboarding.wakeSensitivity === 'sensitive';
  const fragile = policy.reasons.includes('fragile_sleep');
  const hearing = policy.reasons.includes('hearing_concern');
  const safety = useMemo(
    () => ({
      acknowledged: state!.onboarding.audioSafetyAccepted,
      playbackRoute: speaker ? ('speaker' as const) : ('unknown' as const),
      sleepIsFragile: fragile,
      hearingConcern: hearing,
    }),
    [fragile, hearing, speaker, state],
  );
  const audio = useLucidNightAudio({
    volume,
    // 0 is refused by the plan; the start button already explains why.
    timerMinutes: nightWindow?.timerMinutes ?? 0,
    firstCueMinutes: nightWindow?.firstCueMinutes,
    scheduleKey: lucidScheduleKey(sleepSchedule),
    safety,
    policy,
    notificationTitle: copy.cueTitle,
    notificationBody: copy.cueBody,
    experiments,
  });
  const calibration = useMemo(
    () =>
      resolveLucidNightCueCalibration({
        requestedVolume: volume,
        policy,
        experiments,
      }),
    [experiments, policy, volume],
  );
  const signalsSuspended = calibration.status === 'suspended';
  const cueTimes = (
    audio.plan
      ? audio.plan.cues.map((cue) => cue.startsAt)
      : getLucidNightCueOffsets(nightWindow?.timerMinutes ?? 0, calibration.maxCues, nightWindow?.firstCueMinutes)
        .map((offset) => now + offset * 60_000)
  ).map((time) => new Intl.DateTimeFormat(content.locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: sleepSchedule.timeZone,
  }).format(time));
  const signalsAllowed = speaker && canUseLucidNightSignals(policy) && !signalsSuspended && !protectionError;
  const missing = [
    safety.acknowledged ? null : copy.needAck,
    speaker ? null : copy.needSpeaker,
  ].filter(Boolean);
  const ambienceActive = (ambience.isPlaying || ambience.hasStarted) && ambience.remainingSeconds > 0;
  const ambienceTime = `${Math.floor(ambience.remainingSeconds / 60)}:${String(ambience.remainingSeconds % 60).padStart(2, '0')}`;
  const showPlayer = !showSignals && ambienceActive;
  // Android reads the message through its live region; VoiceOver needs an announcement,
  // made once the ambience controls are on screen to give it context.
  useEffect(() => {
    if (showSignals && ambienceNeedsRetry && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(ambienceErrorMessage);
    }
  }, [ambienceErrorMessage, ambienceNeedsRetry, showSignals]);
  const pauseReason = policy.reasons.includes('invalid_sleep_window')
    ? protectionCopy.invalidWindow
    : signalsSuspended
      ? copy.suspended
      : policy.mode === 'recovery'
        ? protectionCopy.recovery
        : fragile || hearing
          ? protectionCopy.paused
          : null;

  const start = async () => {
    // A denied or unsupported notification request must not enable audio
    // elsewhere in the trainer or prompt a cue review the next morning.
    if (!signalsAllowed || nightWindow === null || !(await audio.startNight()) || state!.preferences.audioCuesEnabled) return;
    try {
      await updatePreferences({ audioCuesEnabled: true });
    } catch {
      await audio.stopNight();
      Alert.alert(copy.safety, protectionCopy.saveError);
    }
  };

  const selectAmbience = (nextSoundId: SleepSoundId) => {
    if (ambience.isPlaying || nextSoundId === soundId) return;
    void ambience.stop();
    setSoundId(nextSoundId);
  };

  return (
    <LucidScreen
      testID="lucid-night"
      bottomInset={showPlayer ? 0 : LUCID_TAB_BAR_INSET}
      footer={showPlayer ? (
        <View style={styles.ambiencePlayer}>
          <LucidButton
            testID="lucid-night-ambience-stop"
            label={`${copy[soundId]} · ${ambienceTime} · ${protectionCopy.stop}`}
            icon="stop"
            onPress={() => void ambience.stop()}
          />
        </View>
      ) : undefined}
      contentStyle={styles.screenContent}
      darkTop={lucidArtworkDepth(heroHeight, LucidSpace.xl * 2)}
    >
      <LucidNightSanctuary
        fadeColor={palette.background}
        reflow={reflow}
        source={NIGHT_SANCTUARY}
        onLayout={({ nativeEvent }) => setHeroHeight(nativeEvent.layout.height)}
      />

      <View style={styles.mainContent}>
        <View style={styles.heroCopy}>
          <Text style={[styles.overline, { color: palette.accent }]}>{copy.eyebrow}</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
            {copy.title}
          </Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>{copy.subtitle}</Text>
        </View>

        <SleepWindowArc
          accent={palette.accent}
          accentSoft={palette.accentSoft}
          amber={palette.amber}
          amberSoft={palette.amberSoft}
          bedtime={sleepSchedule.bedtime}
          bedtimeLabel={copy.bedtime}
          border={palette.borderInteractive}
          reflow={reflow}
          text={palette.text}
          textSecondary={palette.textSecondary}
          title={copy.sleepWindow}
          wakeLabel={copy.wakeTime}
          wakeTime={sleepSchedule.wakeTime}
        />

        <View
          style={[
            styles.ritualCard,
            {
              backgroundColor: palette.surface,
              borderColor: audio.plan ? palette.accent : palette.border,
            },
          ]}
        >
          <View style={styles.ritualTop}>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                styles.ritualMark,
                { backgroundColor: audio.plan ? palette.accentSoft : palette.surfaceRaised },
              ]}
            >
              <Ionicons
                color={audio.plan ? palette.accent : palette.textSecondary}
                name={audio.plan ? 'radio' : 'moon'}
                size={LucidIcon.lg}
              />
            </View>
            <View style={styles.ritualCopy}>
              <Text style={[styles.cardTitle, { color: palette.text }]}>
                {audio.plan ? copy.active : copy.prep}
              </Text>
              {audio.plan ? (
                <NightCountdown remaining={audio.remaining} suffix={copy.remaining} color={palette.textSecondary} />
              ) : null}
            </View>
          </View>
          <Text style={[styles.body, { color: palette.textSecondary }]}>{copy.next}</Text>
          {calibration.status === 'reduced' && !pauseReason ? (
            <Text style={[styles.body, { color: palette.textSecondary }]}>{copy.reduced}</Text>
          ) : null}
          {cueTimes.length > 0 && !pauseReason ? (
            <Text style={[styles.body, { color: palette.text }]} testID="lucid-night-cue-times">
              {`${copy.planned} ${cueTimes.join(' · ')}`}
            </Text>
          ) : null}
          {audio.plan ? (
            <LucidButton
              label={copy.stop}
              variant="danger"
              icon="stop"
              onPress={() => void audio.stopNight()}
              testID="lucid-night-stop"
            />
          ) : (
            <LucidButton
              label={copy.start}
              icon="moon"
              disabled={!signalsAllowed || nightWindow === null || audio.isScheduling}
              disabledReason={
                pauseReason ??
                (missing.length
                  ? `${copy.needs} ${missing.join(', ')}`
                  : nightWindow === null
                    ? timerChoice === 'wake' ? copy.wakeTooClose : copy.durationTooShort
                    : undefined)
              }
              onPress={() => void start()}
              testID="lucid-night-start"
            />
          )}
          {audio.error && (!pauseReason || audio.error === 'notification_cancel_failed') ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: palette.danger }]}>
              {audio.error === 'notification_cancel_failed'
                ? protectionCopy.stopError
                : audio.error === 'schedule_changed'
                  ? protectionCopy.rescheduled
                  : copy.failed}
            </Text>
          ) : null}
          {!pauseReason ? (
            <>
              <LucidButton
                label={copy.train}
                variant="secondary"
                icon="musical-notes"
                onPress={() => router.push('/lucid/signal-training')}
                testID="lucid-night-training"
              />
              <Text style={[styles.body, { color: palette.textSecondary }]}>{copy.trainHint}</Text>
            </>
          ) : null}
        </View>

        {/* The wind-down ambience is independent of permission for experimental cues. */}
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>
          {copy.safety}
        </Text>
        <View style={[styles.safetyCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          {content.nightSignals.safeguards.map((item) => (
            <View key={item} style={styles.safeguard}>
              <Ionicons
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                color={palette.accent}
                name="shield-checkmark"
                size={LucidIcon.md}
              />
              <Text style={[styles.safeguardText, { color: palette.textSecondary }]}>{item}</Text>
            </View>
          ))}
          <LucidToggleRow
            title={copy.accept}
            description={content.onboarding.audioPermission}
            value={safety.acknowledged}
            onValueChange={(value) => void updateAudioSafetyConsent(value)}
            icon="shield-checkmark"
            testID="lucid-night-audio-safety"
          />
          <LucidToggleRow
            title={copy.route}
            value={speaker}
            onValueChange={setSpeaker}
            icon="volume-low"
            testID="lucid-night-speaker"
          />
          <LucidToggleRow
            title={habitual ? protectionCopy.habitual : copy.fragile}
            value={fragile}
            disabled={habitual || !!savingConcern}
            onValueChange={(enabled) => void saveConcern('sleepIsFragile', enabled)}
            icon="bed"
            testID="lucid-night-fragile"
          />
          <LucidToggleRow
            title={copy.hearing}
            value={hearing}
            disabled={!!savingConcern}
            onValueChange={(enabled) => void saveConcern('hearingConcern', enabled)}
            icon="ear"
            testID="lucid-night-hearing"
            divider={false}
          />
          {protectionError ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: palette.danger }]}>
              {protectionCopy.saveError}
            </Text>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showSignals ? copy.hideSignals : copy.showSignals}
          accessibilityState={{ expanded: showSignals }}
          onPress={() => setSignalsOpen((open) => !open)}
          testID="lucid-night-signals-toggle"
          style={({ pressed }) => [
            styles.disclosure,
            {
              backgroundColor: palette.surface,
              borderColor: palette.borderInteractive,
              opacity: pressed ? LucidPress.opacity : 1,
            },
          ]}
        >
          <View style={styles.disclosureCopy}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>{copy.signals}</Text>
            <Text style={[styles.body, { color: palette.textSecondary }]}>
              {ambienceActive ? copy[soundId] : content.nightSignals.optionalLabel}
            </Text>
          </View>
          <Ionicons
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            color={palette.textSecondary}
            name={showSignals ? 'chevron-up' : 'chevron-down'}
            size={LucidIcon.lg}
          />
        </Pressable>

        {showSignals ? (
          <View style={styles.signals}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>
              {copy.library}
            </Text>
            <Text style={[styles.body, { color: palette.textSecondary }]}>{copy.ambienceHint}</Text>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={copy.library}
              style={[styles.soundRow, reflow && styles.soundRowReflow]}
            >
              {SLEEP_SOUNDS.map((sound) => {
                const selected = sound.id === soundId;
                return (
                  <Pressable
                    key={sound.id}
                    disabled={ambience.isPlaying}
                    accessibilityRole="radio"
                    accessibilityLabel={copy[sound.id]}
                    accessibilityState={{ checked: selected, selected, disabled: ambience.isPlaying }}
                    onPress={() => selectAmbience(sound.id)}
                    testID={`lucid-night-ambience-${sound.id}`}
                    style={({ pressed }) => [
                      styles.sound,
                      reflow && styles.soundReflow,
                      {
                        backgroundColor: selected ? palette.accentSoft : palette.surfaceRaised,
                        borderColor: selected ? palette.accent : palette.borderInteractive,
                        opacity: pressed ? LucidPress.opacity : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      color={selected ? palette.accent : palette.textSecondary}
                      name={SOUND_ICONS[sound.id]}
                      size={LucidIcon.lg}
                    />
                    <Text style={[styles.soundLabel, { color: palette.text }]}>{copy[sound.id]}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View
              testID="lucid-night-ambience-controls"
              style={[styles.ambienceControls, reflow && styles.ambienceControlsReflow]}
            >
              <View style={[styles.ambienceControl, reflow && styles.ambienceControlReflow]}>
                <LucidButton
                  label={
                    ambienceNeedsRetry
                      ? ambienceCopy.retry
                      : ambience.isPlaying
                        ? copy.ambiencePause
                        : copy.ambiencePlay
                  }
                  variant="secondary"
                  icon={ambienceNeedsRetry ? 'refresh' : ambience.isPlaying ? 'pause' : 'play'}
                  disabled={!ambienceNeedsRetry && (!ambience.isLoaded || ambience.isBuffering)}
                  onPress={() => void (ambience.isPlaying ? ambience.pause() : ambience.play())}
                  testID="lucid-night-ambience-play"
                />
              </View>
              <View style={[styles.ambienceControl, reflow && styles.ambienceControlReflow]}>
                <LucidButton
                  label={copy.ambienceStop}
                  variant="ghost"
                  icon="stop"
                  onPress={() => void ambience.stop()}
                  testID="lucid-night-ambience-stop"
                />
              </View>
            </View>
            {ambience.error ? (
              <Text
                testID="lucid-night-ambience-error"
                accessibilityLiveRegion="polite"
                style={[styles.error, { color: palette.danger }]}
              >
                {ambienceErrorMessage}
              </Text>
            ) : null}

            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>
              {copy.cueSection}
            </Text>
            <LucidButton
              label={copy.preview}
              variant="secondary"
              icon={audio.isPlaying ? 'volume-high' : 'play'}
              disabled={!signalsAllowed || !audio.isLoaded || audio.isScheduling || !!audio.plan}
              onPress={() => void audio.preview()}
              testID="lucid-night-preview"
            />

            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>
              {copy.volume}
            </Text>
            {calibration.status === 'reduced' && calibration.volume < volume && !pauseReason ? (
              <Text style={[styles.body, { color: palette.textSecondary }]}>
                {protectionCopy.effectiveVolume(Math.round(calibration.volume * 100))}
              </Text>
            ) : null}
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={copy.volume}
              style={[styles.levels, reflow && styles.levelsReflow]}
            >
              {VOLUME_OPTIONS.map((value) => {
                const selected = Math.abs(volume - value) < 0.01;
                const label = `${Math.round(value * 100)}%`;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityLabel={`${copy.volume}, ${label}`}
                    accessibilityState={{ checked: selected, selected }}
                    onPress={() => void updatePreferences({ audioVolume: value })}
                    style={({ pressed }) => [
                      styles.level,
                      {
                        backgroundColor: selected ? palette.accent : palette.surfaceRaised,
                        opacity: pressed ? LucidPress.opacity : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.levelText,
                        { color: selected ? palette.onAccent : palette.textSecondary },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.body, { color: palette.textSecondary }]}>{copy.speaker}</Text>
            <Text style={[styles.body, { color: palette.textSecondary }]}>{copy.systemVolume}</Text>

            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>
              {copy.timer}
            </Text>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={copy.timer}
              style={[styles.timerRow, reflow && styles.timerRowReflow]}
            >
              {TIMER_OPTIONS.map((value) => {
                const selected = timerChoice === value;
                const amount = value === 'wake' ? sleepSchedule.wakeTime : value / 60;
                const unit = value === 'wake' ? copy.wakeTime : copy.hours;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityLabel={`${copy.timer}, ${value === 'wake' ? `${unit} ${amount}` : `${amount} ${unit}`}`}
                    accessibilityState={{ checked: selected, selected }}
                    onPress={() => setTimerChoice(value)}
                    testID={`lucid-night-timer-${value}`}
                    style={({ pressed }) => [
                      styles.timer,
                      reflow && styles.timerReflow,
                      {
                        backgroundColor: selected ? palette.amberSoft : palette.surfaceRaised,
                        borderColor: selected ? palette.amber : palette.borderInteractive,
                        opacity: pressed ? LucidPress.opacity : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.timerValue, { color: selected ? palette.amber : palette.text }]}>
                      {amount}
                    </Text>
                    <Text style={[styles.timerLabel, { color: palette.textSecondary }]}>{unit}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <LucidButton label={copy.morning} variant="ghost" icon="sunny" onPress={() => router.push('/lucid/morning')} />
      </View>
    </LucidScreen>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    paddingHorizontal: 0,
    paddingTop: 0,
    gap: 0,
  },
  mainContent: {
    marginTop: -LucidSpace.xl * 2,
    paddingHorizontal: LucidSpace.gutter,
    gap: LucidSpace.lg,
  },
  heroCopy: { gap: LucidSpace.sm },
  overline: {
    fontFamily: 'Outfit_700Bold',
    fontSize: LucidType.overline[0],
    lineHeight: LucidType.overline[1],
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: 'Fraunces_400Regular',
    fontSize: LucidType.display[0],
    lineHeight: LucidType.display[1],
    letterSpacing: -0.8,
  },
  subtitle: {
    fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.bodySm[0],
    lineHeight: LucidType.bodySm[1],
  },
  sleepWindow: {
    minHeight: 94,
    justifyContent: 'center',
  },
  sleepWindowReflow: {
    minHeight: 86,
  },
  sleepWindowVisual: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  sleepEndpoint: {
    width: 82,
    alignItems: 'center',
    gap: 2,
  },
  sleepEndpointReflow: {
    width: 68,
  },
  sleepEndpointIcon: {
    width: 38,
    height: 38,
    borderRadius: LucidRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: LucidSpace.xs,
  },
  sleepDawn: {
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },
  sleepEndpointLabel: {
    fontFamily: 'Outfit_500Medium',
    fontSize: LucidType.overline[0],
    lineHeight: LucidType.overline[1],
  },
  sleepEndpointTime: {
    fontFamily: 'Outfit_700Bold',
    fontSize: LucidType.bodySm[0],
    lineHeight: LucidType.bodySm[1],
    fontVariant: ['tabular-nums'],
  },
  sleepArcTrack: {
    flex: 1,
    minWidth: 60,
    height: 36,
    marginTop: 18,
    position: 'relative',
  },
  sleepArcTrackReflow: {
    minWidth: 32,
  },
  sleepArcLine: {
    height: 32,
    borderTopWidth: 2,
    borderTopLeftRadius: LucidRadius.full,
    borderTopRightRadius: LucidRadius.full,
  },
  sleepArcPoint: {
    position: 'absolute',
    left: '50%',
    top: -2,
    width: 5,
    height: 5,
    marginLeft: -2.5,
    borderRadius: LucidRadius.full,
  },
  ritualCard: {
    borderRadius: LucidRadius.xl,
    borderWidth: 1,
    padding: LucidSpace.lg,
    gap: LucidSpace.md,
  },
  ritualTop: { flexDirection: 'row', alignItems: 'center', gap: LucidSpace.md },
  ritualMark: {
    width: 56,
    height: 56,
    borderRadius: LucidRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ritualCopy: { flex: 1, gap: LucidSpace.xs },
  cardTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: LucidType.h3[0],
    lineHeight: LucidType.h3[1],
  },
  body: {
    fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.caption[0],
    lineHeight: LucidType.caption[1],
  },
  error: {
    fontFamily: 'Outfit_500Medium',
    fontSize: LucidType.caption[0],
    lineHeight: LucidType.caption[1],
  },
  sectionTitle: {
    fontFamily: 'Outfit_500Medium',
    fontSize: LucidType.bodySm[0],
    lineHeight: LucidType.bodySm[1],
    letterSpacing: 0.2,
  },
  safetyCard: {
    borderRadius: LucidRadius.xl,
    borderWidth: 1,
    padding: LucidSpace.lg,
    gap: LucidSpace.md,
  },
  safeguard: { flexDirection: 'row', alignItems: 'flex-start', gap: LucidSpace.sm },
  safeguardText: {
    flex: 1,
    fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.caption[0],
    lineHeight: LucidType.caption[1],
  },
  disclosure: {
    minHeight: 64,
    borderRadius: LucidRadius.xl,
    borderWidth: 1,
    paddingHorizontal: LucidSpace.lg,
    paddingVertical: LucidSpace.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: LucidSpace.md,
  },
  disclosureCopy: { flex: 1, gap: LucidSpace.xs },
  signals: { gap: LucidSpace.md },
  ambiencePlayer: { marginBottom: LUCID_TAB_BAR_INSET, width: '100%', maxWidth: 700, alignSelf: 'center' },
  ambienceControls: { flexDirection: 'row', flexWrap: 'wrap', gap: LucidSpace.sm },
  ambienceControlsReflow: { flexDirection: 'column', flexWrap: 'nowrap' },
  ambienceControl: { flexGrow: 1, flexShrink: 1 },
  ambienceControlReflow: { flexGrow: 0, width: '100%' },
  soundRow: { flexDirection: 'row', gap: LucidSpace.sm },
  soundRowReflow: { flexDirection: 'column' },
  sound: {
    flex: 1,
    minHeight: 88,
    borderRadius: LucidRadius.lg,
    borderWidth: 1,
    padding: LucidSpace.md,
    gap: LucidSpace.sm,
    justifyContent: 'center',
  },
  soundReflow: { width: '100%', flex: 0 },
  soundLabel: {
    fontFamily: 'Outfit_700Bold',
    fontSize: LucidType.caption[0],
    lineHeight: LucidType.caption[1],
  },
  levels: { flexDirection: 'row', gap: LucidSpace.sm },
  levelsReflow: { flexWrap: 'wrap' },
  level: {
    flex: 1,
    minWidth: 56,
    minHeight: 44,
    borderRadius: LucidRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: LucidType.overline[0],
    lineHeight: LucidType.overline[1],
  },
  timerRow: { flexDirection: 'row', gap: LucidSpace.sm },
  timerRowReflow: { flexDirection: 'column' },
  timer: {
    flex: 1,
    minHeight: 76,
    borderRadius: LucidRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: LucidSpace.xs,
  },
  timerReflow: { width: '100%', flex: 0 },
  timerValue: {
    fontFamily: 'Outfit_700Bold',
    fontSize: LucidType.h2[0],
    lineHeight: LucidType.h2[1],
    fontVariant: ['tabular-nums'],
  },
  timerLabel: {
    fontFamily: 'Outfit_500Medium',
    fontSize: LucidType.overline[0],
    lineHeight: LucidType.overline[1],
  },
});
