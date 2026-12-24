import type { LucidLocale } from '@/apps/lucid/core/lib/model';

type NightProtectionCopy = {
  habitual: string;
  paused: string;
  recovery: string;
  invalidWindow: string;
  stopError: string;
  rescheduled: string;
  stop: string;
  saveError: string;
  effectiveVolume: (percent: number) => string;
};

export const nightProtectionCopy = {
  en: {
    habitual: 'My sleep is usually sensitive',
    paused: 'Night cues will stay off tonight. You can rest without interruptions.',
    recovery: 'Your last check-in suggests rest. Night cues will stay off tonight.',
    invalidWindow: 'Choose different bedtime and wake times in Settings. Night cues are paused.',
    rescheduled: 'Your sleep times changed, so the scheduled cues were stopped. Start them again on the Night screen.',
    stopError: 'The cues may still be active. Try stopping them again.',
    stop: 'Stop',
    saveError: 'Could not save this choice. Try again.',
    effectiveVolume: (percent) => `Tonight’s cue volume is limited to ${percent}%.`,
  },
  fr: {
    habitual: 'Mon sommeil est habituellement sensible',
    paused: 'Les signaux restent coupés ce soir. Vous pouvez vous reposer sans interruption.',
    recovery: 'Votre dernier bilan invite au repos. Les signaux restent coupés ce soir.',
    invalidWindow: 'Choisissez des heures de coucher et de réveil différentes dans Réglages. Les signaux restent en pause.',
    rescheduled: 'Vos horaires ont changé : les signaux programmés ont été arrêtés. Relancez-les dans l’écran Nuit.',
    stopError: 'Les signaux sont peut-être encore actifs. Essayez de les arrêter à nouveau.',
    stop: 'Arrêter',
    saveError: 'Ce choix n’a pas pu être enregistré. Réessayez.',
    effectiveVolume: (percent) => `Ce soir, le volume du signal est limité à ${percent} %.`,
  },
  es: {
    habitual: 'Mi sueño suele ser sensible',
    paused: 'Las señales seguirán apagadas esta noche. Puedes descansar sin interrupciones.',
    recovery: 'Tu último registro sugiere descansar. Las señales seguirán apagadas esta noche.',
    invalidWindow: 'Elige horas distintas para acostarte y despertarte en Ajustes. Las señales están en pausa.',
    rescheduled: 'Tus horarios han cambiado y las señales programadas se han detenido. Vuelve a iniciarlas en la pantalla Noche.',
    stopError: 'Las señales podrían seguir activas. Intenta detenerlas de nuevo.',
    stop: 'Detener',
    saveError: 'No se pudo guardar esta opción. Vuelve a intentarlo.',
    effectiveVolume: (percent) => `Esta noche el volumen de la señal está limitado al ${percent} %.`,
  },
  de: {
    habitual: 'Mein Schlaf ist gewöhnlich empfindlich',
    paused: 'Die Signale bleiben heute Nacht aus. Du kannst ungestört schlafen.',
    recovery: 'Dein letzter Eintrag spricht für Ruhe. Die Signale bleiben heute Nacht aus.',
    invalidWindow: 'Wähle in den Einstellungen unterschiedliche Schlafens- und Aufstehzeiten. Die Signale pausieren.',
    rescheduled: 'Deine Schlafzeiten haben sich geändert, daher wurden die geplanten Signale gestoppt. Starte sie auf dem Nacht-Bildschirm neu.',
    stopError: 'Die Signale sind möglicherweise noch aktiv. Versuche erneut, sie zu stoppen.',
    stop: 'Stoppen',
    saveError: 'Die Auswahl konnte nicht gespeichert werden. Versuche es erneut.',
    effectiveVolume: (percent) => `Heute Nacht ist die Signallautstärke auf ${percent} % begrenzt.`,
  },
  it: {
    habitual: 'Di solito ho il sonno leggero',
    paused: 'Stanotte i segnali resteranno disattivati. Puoi riposare senza interruzioni.',
    recovery: 'Il tuo ultimo resoconto suggerisce di riposare. Stanotte i segnali resteranno disattivati.',
    invalidWindow: 'Scegli orari diversi per il sonno e il risveglio nelle Impostazioni. I segnali sono in pausa.',
    rescheduled: 'I tuoi orari sono cambiati e i segnali programmati sono stati fermati. Riavviali nella schermata Notte.',
    stopError: 'I segnali potrebbero essere ancora attivi. Prova di nuovo a fermarli.',
    stop: 'Ferma',
    saveError: 'Impossibile salvare questa scelta. Riprova.',
    effectiveVolume: (percent) => `Stanotte il volume del segnale è limitato al ${percent}%.`,
  },
} satisfies Record<LucidLocale, NightProtectionCopy>;
