import type { AppLanguage, SessionId } from '@/lib/types';

export const PROGRAM_IDS = ['night', 'calm', 'focus'] as const;
export type ProgramId = typeof PROGRAM_IDS[number];
type Week<T> = readonly [T, T, T, T, T, T, T];

export const PROGRAM_SESSIONS: Record<ProgramId, Week<SessionId>> = {
  night: [
    'sleep-quick-fall', 'sleep-descent', 'dream-threshold', 'stress-day-close',
    'sleep-night-return', 'sleep-body-scan', 'anxiety-evening',
  ],
  calm: [
    'anxiety-ground', 'stress-shoulders', 'stress-unclench', 'anxiety-wave',
    'anxiety-chest', 'stress-storm', 'gratitude-year',
  ],
  focus: [
    'focus-morning', 'gratitude-three', 'focus-one-thing', 'focus-thread',
    'gratitude-people', 'gratitude-ordinary', 'focus-deep',
  ],
};

export const PROGRAM_LENGTH = PROGRAM_SESSIONS.night.length;

export function isProgramId(id: unknown): id is ProgramId {
  return PROGRAM_IDS.some((candidate) => id === candidate);
}

type ProgramCopy = {
  collection: string;
  duration: string;
  day: (n: number) => string;
  start: string;
  pause: string;
  resume: string;
  paused: string;
  current: string;
  done: string;
  finished: string;
  today: string;
  preview: string;
  rule: string;
  switchNotice: (name: string) => string;
  error: string;
  titles: Record<ProgramId, string>;
  rituals: Record<ProgramId, Week<string>>;
};

/** Each invitation is a brief, concrete gesture to make before pressing play. */
export const PROGRAM_COPY: Record<AppLanguage, ProgramCopy> = {
  fr: {
    collection: 'Programmes', duration: '7 jours · 5 à 20 min', day: n => `Jour ${n}`,
    start: 'Commencer', pause: 'Mettre en pause', resume: 'Reprendre', paused: 'En pause',
    current: 'En cours', done: 'Terminé', finished: 'Sept jours accomplis',
    today: 'Jour validé. La suite demain.', preview: 'Aperçu',
    rule: 'Terminez la séance proposée pour avancer d’une étape par jour.',
    switchNotice: name => `« ${name} » sera mis en pause.`,
    error: 'Le suivi est indisponible sur cet appareil.',
    titles: { night: 'Vers la nuit', calm: 'Retrouver son calme', focus: 'Cultiver l’attention' },
    rituals: {
      night: [
        'Baissez la lumière et laissez votre regard se poser dans la pénombre.',
        'Glissez une main sous l’oreiller et laissez passer trois souffles.',
        'Fermez les yeux. Quelle couleur reste derrière vos paupières ?',
        'Notez une tâche pour demain, puis refermez le carnet.',
        'Repérez le son le plus lointain, puis celui de votre souffle.',
        'Lissez le drap du bout des doigts. Laissez le lit porter votre poids.',
        'Baissez la lumière, écoutez un son et laissez le reste attendre demain.',
      ],
      calm: [
        'Posez les pieds à plat et sentez le sol sous chaque talon.',
        'Montez les épaules à votre rythme, puis laissez-les retomber.',
        'Ouvrez les mains. Laissez un peu d’espace entre vos dents.',
        'Choisissez une sensation et observez ce qui change en trois souffles.',
        'Posez une main sur le sternum. Suivez son mouvement naturel.',
        'Dans les bruits alentour, trouvez un son stable auquel revenir.',
        'Pensez à une difficulté passée. Quel geste vous a aidé à la traverser ?',
      ],
      focus: [
        'Écrivez sur un papier la seule chose à commencer ce matin.',
        'Repérez trois détails agréables sur le chemin de votre regard.',
        'Écartez un objet qui vous distrait. Gardez un seul point de repère.',
        'À chaque distraction, dites doucement « ici » et revenez au souffle.',
        'Repensez à une conversation. Retrouvez le timbre de l’autre voix.',
        'Examinez un objet familier jusqu’à y découvrir un détail nouveau.',
        'Dégagez votre espace. Choisissez une tâche et le premier geste pour la lancer.',
      ],
    },
  },
  en: {
    collection: 'Programs', duration: '7 days · 5–20 min', day: n => `Day ${n}`,
    start: 'Start', pause: 'Pause program', resume: 'Resume', paused: 'Paused',
    current: 'In progress', done: 'Completed', finished: 'Seven days complete',
    today: 'Day complete. Continue tomorrow.', preview: 'Preview',
    rule: 'Complete the featured session to advance one step per day.',
    switchNotice: name => `“${name}” will be paused.`,
    error: 'Progress tracking is unavailable on this device.',
    titles: { night: 'Into the night', calm: 'Finding calm', focus: 'Steady attention' },
    rituals: {
      night: [
        'Dim the lights and let your eyes settle in the soft light.',
        'Slip one hand under your pillow for three breaths.',
        'Close your eyes. What colour lingers behind your eyelids?',
        'Write down one task for tomorrow and close your notebook.',
        'Find the most distant sound, then the sound of your breath.',
        'Smooth the sheet with your fingertips. Let the bed hold your weight.',
        'Dim the lights, listen for a sound and leave the rest until tomorrow.',
      ],
      calm: [
        'Place your feet flat and feel the ground beneath each heel.',
        'Gently lift your shoulders, then let them drop.',
        'Open your hands. Leave a little space between your teeth.',
        'Choose a sensation and watch how it changes over three breaths.',
        'Rest a hand on your breastbone. Follow its natural movement.',
        'Find one steady sound around you that you can return to.',
        'Recall a past difficulty. What small act helped you through it?',
      ],
      focus: [
        'Write down the one thing you want to start this morning.',
        'Let your gaze wander and notice three pleasing details.',
        'Move a distraction out of sight. Keep one point of focus.',
        'When your mind wanders, quietly say “here” and return to your breath.',
        'Recall a conversation. Remember the sound of the other person’s voice.',
        'Look at a familiar object until you discover something new.',
        'Clear your space. Choose a task and the first move to begin it.',
      ],
    },
  },
  es: {
    collection: 'Programas', duration: '7 días · 5 a 20 min', day: n => `Día ${n}`,
    start: 'Empezar', pause: 'Pausar el programa', resume: 'Retomar', paused: 'En pausa',
    current: 'En curso', done: 'Completado', finished: 'Siete días completados',
    today: 'Día completado. Continúa mañana.', preview: 'Vista previa',
    rule: 'Termina la sesión del día para avanzar. Cuenta una por día.',
    switchNotice: name => `«${name}» quedará en pausa.`,
    error: 'El seguimiento no está disponible en este dispositivo.',
    titles: { night: 'Hacia la noche', calm: 'Recobrar la calma', focus: 'Cultivar la atención' },
    rituals: {
      night: [
        'Baja la luz y deja que tu mirada descanse en la penumbra.',
        'Pon una mano bajo la almohada durante tres respiraciones.',
        'Cierra los ojos. ¿Qué color queda tras los párpados?',
        'Apunta una tarea para mañana y cierra el cuaderno.',
        'Escucha el sonido más lejano y luego el de tu respiración.',
        'Alisa la sábana con las yemas de los dedos. Deja que la cama te sostenga.',
        'Baja la luz, escucha un sonido y deja el resto para mañana.',
      ],
      calm: [
        'Apoya los pies y siente el suelo bajo cada talón.',
        'Eleva los hombros suavemente y déjalos caer.',
        'Abre las manos. Deja un poco de espacio entre los dientes.',
        'Elige una sensación y observa cómo cambia en tres respiraciones.',
        'Apoya una mano en el esternón. Sigue su movimiento natural.',
        'Busca un sonido constante a tu alrededor al que puedas volver.',
        'Recuerda una dificultad pasada. ¿Qué gesto te ayudó a superarla?',
      ],
      focus: [
        'Anota lo único que quieres empezar esta mañana.',
        'Deja que tu mirada encuentre tres detalles agradables.',
        'Aparta una distracción y conserva un solo punto de referencia.',
        'Cuando te distraigas, di en voz baja «aquí» y vuelve a tu respiración.',
        'Recuerda una conversación y recupera el timbre de la otra voz.',
        'Mira un objeto familiar hasta descubrir un detalle nuevo.',
        'Despeja tu espacio. Elige una tarea y el primer paso para empezarla.',
      ],
    },
  },
  de: {
    collection: 'Programme', duration: '7 Tage · 5–20 Min.', day: n => `Tag ${n}`,
    start: 'Beginnen', pause: 'Programm pausieren', resume: 'Fortsetzen', paused: 'Pausiert',
    current: 'Aktiv', done: 'Abgeschlossen', finished: 'Sieben Tage geschafft',
    today: 'Für heute geschafft. Morgen geht es weiter.', preview: 'Vorschau',
    rule: 'Schließe die heutige Einheit ab. Pro Kalendertag zählt ein Schritt.',
    switchNotice: name => `„${name}“ wird pausiert.`,
    error: 'Der Fortschritt ist auf diesem Gerät nicht verfügbar.',
    titles: { night: 'In die Nacht', calm: 'Zur Ruhe kommen', focus: 'Aufmerksam bleiben' },
    rituals: {
      night: [
        'Dimme das Licht und lass deinen Blick im Halbdunkel ruhen.',
        'Schiebe für drei Atemzüge eine Hand unter dein Kissen.',
        'Schließe die Augen. Welche Farbe bleibt hinter deinen Lidern?',
        'Notiere eine Aufgabe für morgen und schließe das Notizbuch.',
        'Höre auf das fernste Geräusch und dann auf deinen Atem.',
        'Streiche mit den Fingerspitzen über das Laken. Lass dich vom Bett tragen.',
        'Dimme das Licht, lausche einem Geräusch und lass den Rest bis morgen ruhen.',
      ],
      calm: [
        'Stelle beide Füße flach auf und spüre den Boden unter jeder Ferse.',
        'Hebe sanft die Schultern und lass sie wieder sinken.',
        'Öffne die Hände. Lass zwischen den Zähnen etwas Platz.',
        'Wähle eine Empfindung. Wie verändert sie sich in drei Atemzügen?',
        'Lege eine Hand auf das Brustbein und folge seiner natürlichen Bewegung.',
        'Finde ein gleichmäßiges Geräusch, zu dem du zurückkehren kannst.',
        'Denk an eine frühere Schwierigkeit. Was hat dir damals geholfen?',
      ],
      focus: [
        'Schreibe die eine Sache auf, mit der du heute Morgen anfangen möchtest.',
        'Lass den Blick wandern und finde drei schöne Einzelheiten.',
        'Räume eine Ablenkung beiseite. Wähle einen einzigen Bezugspunkt.',
        'Wenn du abschweifst, sage leise „hier“ und komm zum Atem zurück.',
        'Erinnere dich an ein Gespräch und an den Klang der anderen Stimme.',
        'Betrachte einen vertrauten Gegenstand, bis du etwas Neues entdeckst.',
        'Räume deinen Platz frei. Wähle eine Aufgabe und den ersten Handgriff.',
      ],
    },
  },
  it: {
    collection: 'Programmi', duration: '7 giorni · 5–20 min', day: n => `Giorno ${n}`,
    start: 'Inizia', pause: 'Metti in pausa', resume: 'Riprendi', paused: 'In pausa',
    current: 'In corso', done: 'Completato', finished: 'Sette giorni completati',
    today: 'Per oggi hai finito. Continua domani.', preview: 'Anteprima',
    rule: 'Completa la sessione del giorno. Puoi avanzare una volta al giorno.',
    switchNotice: name => `«${name}» verrà messo in pausa.`,
    error: 'I progressi non sono disponibili su questo dispositivo.',
    titles: { night: 'Verso la notte', calm: 'Ritrovare la calma', focus: 'Coltivare l’attenzione' },
    rituals: {
      night: [
        'Abbassa la luce e lascia riposare lo sguardo nella penombra.',
        'Infila una mano sotto il cuscino per tre respiri.',
        'Chiudi gli occhi. Che colore rimane dietro le palpebre?',
        'Annota un impegno per domani e chiudi il quaderno.',
        'Ascolta il suono più lontano e poi quello del respiro.',
        'Liscia il lenzuolo con le dita. Lascia che il letto sostenga il tuo peso.',
        'Abbassa la luce, ascolta un suono e lascia il resto a domani.',
      ],
      calm: [
        'Appoggia i piedi a terra e senti il pavimento sotto ogni tallone.',
        'Solleva dolcemente le spalle, poi lasciale ricadere.',
        'Apri le mani. Lascia un po’ di spazio tra i denti.',
        'Scegli una sensazione e osserva come cambia in tre respiri.',
        'Appoggia una mano sullo sterno. Segui il suo movimento naturale.',
        'Trova intorno a te un suono costante a cui tornare.',
        'Ripensa a una difficoltà passata. Quale gesto ti ha aiutato a superarla?',
      ],
      focus: [
        'Scrivi la sola cosa che vuoi iniziare stamattina.',
        'Lascia vagare lo sguardo e nota tre dettagli piacevoli.',
        'Allontana una distrazione. Scegli un solo punto di riferimento.',
        'Se ti distrai, di’ piano «qui» e torna al respiro.',
        'Ripensa a una conversazione e ricorda il timbro dell’altra voce.',
        'Osserva un oggetto familiare finché non scopri un dettaglio nuovo.',
        'Libera il tuo spazio. Scegli un compito e il primo gesto per iniziarlo.',
      ],
    },
  },
  pt: {
    collection: 'Programas', duration: '7 dias · 5 a 20 min', day: n => `Dia ${n}`,
    start: 'Começar', pause: 'Pausar o programa', resume: 'Retomar', paused: 'Em pausa',
    current: 'Em andamento', done: 'Concluído', finished: 'Sete dias concluídos',
    today: 'Dia concluído. Continue amanhã.', preview: 'Prévia',
    rule: 'Conclua a sessão de hoje para avançar. Vale uma etapa por dia.',
    switchNotice: name => `“${name}” ficará em pausa.`,
    error: 'O progresso não está disponível neste dispositivo.',
    titles: { night: 'Ao cair da noite', calm: 'Recuperar a calma', focus: 'Cultivar a atenção' },
    rituals: {
      night: [
        'Diminua a luz e deixe seu olhar descansar na penumbra.',
        'Deixe uma mão sob o travesseiro por três respirações.',
        'Feche os olhos. Que cor permanece atrás das pálpebras?',
        'Anote uma tarefa para amanhã e feche o caderno.',
        'Ouça o som mais distante e depois o da sua respiração.',
        'Alise o lençol com a ponta dos dedos. Deixe a cama sustentar seu peso.',
        'Diminua a luz, ouça um som e deixe o resto para amanhã.',
      ],
      calm: [
        'Apoie os pés no chão e sinta o piso sob cada calcanhar.',
        'Eleve os ombros devagar e solte-os.',
        'Abra as mãos. Deixe um pequeno espaço entre os dentes.',
        'Escolha uma sensação e observe como ela muda em três respirações.',
        'Apoie uma mão no peito. Acompanhe seu movimento natural.',
        'Encontre um som constante ao seu redor para o qual possa voltar.',
        'Lembre uma dificuldade passada. Que gesto ajudou você a superá-la?',
      ],
      focus: [
        'Anote a única coisa que quer começar nesta manhã.',
        'Deixe o olhar passear e encontre três detalhes agradáveis.',
        'Afaste uma distração. Escolha um único ponto de referência.',
        'Quando se distrair, diga baixinho “aqui” e volte à respiração.',
        'Lembre uma conversa e recorde o timbre da outra voz.',
        'Observe um objeto familiar até descobrir um detalhe novo.',
        'Libere seu espaço. Escolha uma tarefa e o primeiro gesto para começar.',
      ],
    },
  },
};
