import type { LucidLocale } from '@/apps/lucid/core/lib/model';

type SignalTrainingCopy = {
  eyebrow: string;
  title: string;
  subtitle: string;
  why: string;
  order: string;
  screen: string;
  length: string;
  full: string;
  fullHint: string;
  short: string;
  shortHint: string;
  minutes: (count: number) => string;
  speaker: string;
  start: string;
  needSpeaker: string;
  needConsent: string;
  blocked: string;
  loading: string;
  settle: string;
  steps: readonly [string, string, string, string];
  recap: string;
  rest: string;
  paused: string;
  failed: string;
  done: string;
  pause: string;
  resume: string;
  stop: string;
  close: string;
};

export const signalTrainingCopy = {
  en: {
    eyebrow: 'Before sleep',
    title: 'Learn your signal',
    subtitle: 'Link the chime to one habit: noticing what you are living right now.',
    why: 'Tonight’s cue only makes sense if your mind already knows it. Small home studies tested this pairing with encouraging but mixed results. It remains experimental.',
    order: 'Start tonight’s signals first. You may fall asleep during this training, and that is fine.',
    screen: 'Keep the app open: locking the phone pauses the training. Read the first instructions, then place it face down when they ask you to close your eyes.',
    length: 'Duration',
    full: 'Full',
    fullHint: 'Closest to the study',
    short: 'Short',
    shortHint: 'For a tired evening',
    minutes: (count) => `about ${count} min`,
    speaker: 'I will use the phone speaker',
    start: 'Start training',
    needSpeaker: 'Confirm the phone speaker first.',
    needConsent: 'Accept the audio safety rules on the Night screen first.',
    blocked: 'Night cues are paused for now, so this training is too. You can simply rest.',
    loading: 'Preparing the sound…',
    settle: 'Settle in. The chime is about to play.',
    steps: [
      'This sound means: notice what you are living, right now.',
      'Feel your breath and your body. What seems ordinary? What seems odd?',
      'Ask yourself sincerely: am I dreaming?',
      'Picture a recent dream. You hear the chime, and you realize that you are dreaming.',
    ],
    recap: 'At the chime, notice your breath, your body and the scene. Then ask: am I dreaming?',
    rest: 'Place the phone face down and close your eyes. At each chime, notice your breath, your body and the scene, then let sleep come.',
    paused: 'Training paused',
    failed: 'The sound could not play. Resume to try again.',
    done: 'Training complete. Good night.',
    pause: 'Pause',
    resume: 'Resume',
    stop: 'Stop',
    close: 'Close',
  },
  fr: {
    eyebrow: 'Avant le sommeil',
    title: 'Apprenez votre signal',
    subtitle: 'Associez le carillon à un seul réflexe : observer ce que vous vivez, là, maintenant.',
    why: 'Le signal de la nuit n’a de sens que si votre esprit le connaît déjà. De petites études à domicile ont testé cette association, avec des résultats encourageants mais inégaux. Elle reste expérimentale.',
    order: 'Démarrez d’abord les signaux de la nuit. Vous pouvez vous endormir pendant l’entraînement, ce n’est pas un problème.',
    screen: 'Gardez l’application ouverte : verrouiller le téléphone met l’entraînement en pause. Lisez les premières consignes, puis posez-le face contre table quand elles vous invitent à fermer les yeux.',
    length: 'Durée',
    full: 'Complet',
    fullHint: 'Le plus proche de l’étude',
    short: 'Court',
    shortHint: 'Pour un soir de fatigue',
    minutes: (count) => `environ ${count} min`,
    speaker: 'J’utiliserai le haut-parleur du téléphone',
    start: 'Commencer l’entraînement',
    needSpeaker: 'Confirmez d’abord le haut-parleur du téléphone.',
    needConsent: 'Acceptez d’abord les règles de sécurité audio dans l’écran Nuit.',
    blocked: 'Les signaux nocturnes sont en pause pour le moment, et cet entraînement aussi. Vous pouvez simplement vous reposer.',
    loading: 'Préparation du son…',
    settle: 'Installez-vous. Le carillon va retentir.',
    steps: [
      'Ce son veut dire : observez ce que vous vivez, là, maintenant.',
      'Sentez votre souffle et votre corps. Qu’est-ce qui paraît normal ? Qu’est-ce qui paraît étrange ?',
      'Demandez-vous sincèrement : est-ce que je rêve ?',
      'Revoyez un rêve récent. Vous entendez le carillon et vous comprenez que vous rêvez.',
    ],
    recap: 'Au carillon, observez votre souffle, votre corps et la scène. Puis demandez-vous : est-ce que je rêve ?',
    rest: 'Posez le téléphone face contre table et fermez les yeux. À chaque carillon, observez votre souffle, votre corps et la scène, puis laissez venir le sommeil.',
    paused: 'Entraînement en pause',
    failed: 'Le son n’a pas pu être lu. Reprenez pour réessayer.',
    done: 'Entraînement terminé. Bonne nuit.',
    pause: 'Mettre en pause',
    resume: 'Reprendre',
    stop: 'Arrêter',
    close: 'Fermer',
  },
  es: {
    eyebrow: 'Antes de dormir',
    title: 'Aprende tu señal',
    subtitle: 'Asocia el carillón a un solo reflejo: observar lo que vives aquí y ahora.',
    why: 'La señal nocturna solo tiene sentido si tu mente ya la conoce. Pequeños estudios en casa probaron esta asociación, con resultados alentadores pero desiguales. Sigue siendo experimental.',
    order: 'Inicia primero las señales de la noche. Puedes dormirte durante el entrenamiento, no pasa nada.',
    screen: 'Mantén la app abierta: si bloqueas el teléfono, el entrenamiento se pausa. Lee las primeras indicaciones y déjalo boca abajo cuando te pidan cerrar los ojos.',
    length: 'Duración',
    full: 'Completo',
    fullHint: 'El más cercano al estudio',
    short: 'Corto',
    shortHint: 'Para una noche de cansancio',
    minutes: (count) => `unos ${count} min`,
    speaker: 'Usaré el altavoz del teléfono',
    start: 'Empezar el entrenamiento',
    needSpeaker: 'Confirma primero el altavoz del teléfono.',
    needConsent: 'Acepta primero las reglas de seguridad de audio en la pantalla Noche.',
    blocked: 'Las señales nocturnas están en pausa por ahora, y este entrenamiento también. Puedes simplemente descansar.',
    loading: 'Preparando el sonido…',
    settle: 'Acomódate. El carillón está a punto de sonar.',
    steps: [
      'Este sonido significa: observa lo que vives aquí y ahora.',
      'Siente tu respiración y tu cuerpo. ¿Qué parece normal? ¿Qué parece extraño?',
      'Pregúntate con sinceridad: ¿estoy soñando?',
      'Imagina un sueño reciente. Oyes el carillón y te das cuenta de que estás soñando.',
    ],
    recap: 'Con el carillón, observa tu respiración, tu cuerpo y la escena. Luego pregúntate: ¿estoy soñando?',
    rest: 'Deja el teléfono boca abajo y cierra los ojos. Con cada carillón, observa tu respiración, tu cuerpo y la escena, y deja que llegue el sueño.',
    paused: 'Entrenamiento en pausa',
    failed: 'No se pudo reproducir el sonido. Reanuda para volver a intentarlo.',
    done: 'Entrenamiento terminado. Buenas noches.',
    pause: 'Pausar',
    resume: 'Reanudar',
    stop: 'Detener',
    close: 'Cerrar',
  },
  de: {
    eyebrow: 'Vor dem Schlaf',
    title: 'Lerne dein Signal',
    subtitle: 'Verbinde das Glockenspiel mit einer Gewohnheit: wahrnehmen, was du gerade erlebst.',
    why: 'Das Nachtsignal ergibt nur Sinn, wenn dein Geist es schon kennt. Kleine Heimstudien haben diese Verknüpfung getestet, mit ermutigenden, aber uneinheitlichen Ergebnissen. Sie bleibt experimentell.',
    order: 'Starte zuerst die Nachtsignale. Du darfst während des Trainings einschlafen, das ist in Ordnung.',
    screen: 'Lass die App geöffnet: Beim Sperren des Telefons pausiert das Training. Lies die ersten Anweisungen und lege es mit dem Bildschirm nach unten, sobald du die Augen schließen sollst.',
    length: 'Dauer',
    full: 'Vollständig',
    fullHint: 'Am nächsten an der Studie',
    short: 'Kurz',
    shortHint: 'Für einen müden Abend',
    minutes: (count) => `etwa ${count} Min.`,
    speaker: 'Ich nutze den Telefonlautsprecher',
    start: 'Training starten',
    needSpeaker: 'Bestätige zuerst den Telefonlautsprecher.',
    needConsent: 'Akzeptiere zuerst die Regeln zur Audiosicherheit auf dem Nacht-Bildschirm.',
    blocked: 'Die Nachtsignale pausieren gerade, dieses Training also auch. Du kannst dich einfach ausruhen.',
    loading: 'Der Klang wird vorbereitet…',
    settle: 'Mach es dir bequem. Gleich erklingt das Glockenspiel.',
    steps: [
      'Dieser Klang bedeutet: Nimm wahr, was du gerade erlebst.',
      'Spüre deinen Atem und deinen Körper. Was wirkt normal? Was wirkt seltsam?',
      'Frage dich ehrlich: Träume ich?',
      'Stell dir einen Traum der letzten Zeit vor. Du hörst das Glockenspiel und erkennst, dass du träumst.',
    ],
    recap: 'Beim Glockenspiel: Nimm Atem, Körper und Umgebung wahr. Frage dich dann: Träume ich?',
    rest: 'Lege das Telefon mit dem Bildschirm nach unten und schließe die Augen. Nimm bei jedem Klang Atem, Körper und Umgebung wahr und lass dann den Schlaf kommen.',
    paused: 'Training pausiert',
    failed: 'Der Klang konnte nicht abgespielt werden. Setze fort, um es erneut zu versuchen.',
    done: 'Training beendet. Gute Nacht.',
    pause: 'Pausieren',
    resume: 'Fortsetzen',
    stop: 'Stoppen',
    close: 'Schließen',
  },
  it: {
    eyebrow: 'Prima di dormire',
    title: 'Impara il tuo segnale',
    subtitle: 'Associa il carillon a un solo riflesso: osservare ciò che vivi, qui e ora.',
    why: 'Il segnale notturno ha senso solo se la tua mente lo conosce già. Piccoli studi a casa hanno provato questa associazione, con risultati incoraggianti ma disomogenei. Resta sperimentale.',
    order: 'Avvia prima i segnali della notte. Puoi addormentarti durante l’allenamento, va bene così.',
    screen: 'Tieni aperta l’app: se blocchi il telefono, l’allenamento va in pausa. Leggi le prime indicazioni, poi appoggialo a faccia in giù quando ti invitano a chiudere gli occhi.',
    length: 'Durata',
    full: 'Completo',
    fullHint: 'Il più vicino allo studio',
    short: 'Breve',
    shortHint: 'Per una sera di stanchezza',
    minutes: (count) => `circa ${count} min`,
    speaker: 'Userò l’altoparlante del telefono',
    start: 'Inizia l’allenamento',
    needSpeaker: 'Conferma prima l’altoparlante del telefono.',
    needConsent: 'Accetta prima le regole di sicurezza audio nella schermata Notte.',
    blocked: 'I segnali notturni sono in pausa per ora, e anche questo allenamento. Puoi semplicemente riposare.',
    loading: 'Preparazione del suono…',
    settle: 'Sistemati bene. Il carillon sta per suonare.',
    steps: [
      'Questo suono significa: osserva ciò che vivi, qui e ora.',
      'Senti il respiro e il corpo. Che cosa sembra normale? Che cosa sembra strano?',
      'Chiediti sinceramente: sto sognando?',
      'Immagina un sogno recente. Senti il carillon e capisci che stai sognando.',
    ],
    recap: 'Al carillon, osserva il respiro, il corpo e la scena. Poi chiediti: sto sognando?',
    rest: 'Appoggia il telefono a faccia in giù e chiudi gli occhi. A ogni carillon, osserva il respiro, il corpo e la scena, poi lascia arrivare il sonno.',
    paused: 'Allenamento in pausa',
    failed: 'Impossibile riprodurre il suono. Riprendi per riprovare.',
    done: 'Allenamento terminato. Buona notte.',
    pause: 'Metti in pausa',
    resume: 'Riprendi',
    stop: 'Ferma',
    close: 'Chiudi',
  },
} satisfies Record<LucidLocale, SignalTrainingCopy>;
