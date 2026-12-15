import type { LucidLocale, LucidProgramSession } from './types';

type DaytimeExercise = Pick<LucidProgramSession, 'title' | 'steps' | 'reflectionPrompt'>;
type DaytimeCopy = {
  chooseDay: string;
  chooseAwakening: string;
  objective: string;
  caution: string;
  'mild-06': DaytimeExercise;
  'ssild-06': DaytimeExercise;
  'wbtb-05': DaytimeExercise;
};

const DAYTIME: Record<LucidLocale, DaytimeCopy> = {
  fr: {
    chooseDay: 'Préparer en journée',
    chooseAwakening: 'Je viens de me réveiller naturellement',
    objective: 'Ces trois gestes suffisent pour terminer la séance en journée.',
    caution: 'Aucun réveil automatique n’est programmé. Aucun essai nocturne ne sera enregistré.',
    'mild-06': {
      title: 'Répéter l’intention en journée',
      steps: [
        'Choisissez une scène familière et imaginez un détail surprenant.',
        'Revoyez ce détail et dites-vous une fois « Je rêve ».',
        'Laissez la scène s’effacer et revenez à ce qui vous entoure.',
      ],
      reflectionPrompt: 'Quel détail vous aiderait à reconnaître un rêve ?',
    },
    'ssild-06': {
      title: 'Un cycle en journée',
      steps: [
        'Les yeux ouverts, remarquez une couleur autour de vous.',
        'Écoutez un son familier pendant quelques secondes.',
        'Sentez vos pieds au sol puis relâchez votre attention.',
      ],
      reflectionPrompt: 'Quel sens avez-vous remarqué le plus facilement ?',
    },
    'wbtb-05': {
      title: 'Préparer la nuit en journée',
      steps: [
        'Imaginez une nuit où vous dormez sans interruption. Laissez la pratique de côté.',
        'Choisissez un signe de fatigue qui vous ferait renoncer à un exercice.',
        'Répétez votre décision « Si la fatigue se fait sentir, je me rendors ».',
      ],
      reflectionPrompt: 'Dans quelle situation choisirez-vous de continuer à dormir ?',
    },
  },
  en: {
    chooseDay: 'Prepare during the day',
    chooseAwakening: 'I just woke up naturally',
    objective: 'These three daytime steps are enough to complete this lesson.',
    caution: 'No alarm is scheduled automatically. No nighttime attempt will be logged.',
    'mild-06': {
      title: 'Rehearse your intention by day',
      steps: [
        'Choose a familiar scene and imagine one surprising detail.',
        'Picture that detail again and say to yourself once, “I’m dreaming.”',
        'Let the scene fade and return your attention to your surroundings.',
      ],
      reflectionPrompt: 'What detail could help you recognize a dream?',
    },
    'ssild-06': {
      title: 'One daytime cycle',
      steps: [
        'With your eyes open, notice one color around you.',
        'Listen to a familiar sound for a few seconds.',
        'Feel your feet on the ground, then relax your attention.',
      ],
      reflectionPrompt: 'Which sense was easiest to notice?',
    },
    'wbtb-05': {
      title: 'Plan for the night by day',
      steps: [
        'Picture a night of uninterrupted sleep. Let the exercise go.',
        'Choose one sign of tiredness that would make you skip practice.',
        'Rehearse your decision, “If I’m tired, I’ll go back to sleep.”',
      ],
      reflectionPrompt: 'When would you choose to keep sleeping?',
    },
  },
  es: {
    chooseDay: 'Preparar de día',
    chooseAwakening: 'Acabo de despertarme de forma natural',
    objective: 'Estos tres pasos durante el día bastan para completar la sesión.',
    caution: 'No se programa ninguna alarma automática ni se registra un intento nocturno.',
    'mild-06': {
      title: 'Ensaya tu intención de día',
      steps: [
        'Elige una escena familiar e imagina un detalle sorprendente.',
        'Visualiza ese detalle otra vez y repite una vez «Estoy soñando».',
        'Deja que la escena se desvanezca y vuelve a prestar atención a tu entorno.',
      ],
      reflectionPrompt: '¿Qué detalle podría ayudarte a reconocer un sueño?',
    },
    'ssild-06': {
      title: 'Un ciclo durante el día',
      steps: [
        'Con los ojos abiertos, observa un color a tu alrededor.',
        'Escucha un sonido familiar durante unos segundos.',
        'Siente los pies en el suelo y relaja tu atención.',
      ],
      reflectionPrompt: '¿Qué sentido te resultó más fácil percibir?',
    },
    'wbtb-05': {
      title: 'Prepara la noche de día',
      steps: [
        'Imagina que duermes toda la noche sin interrupciones. Deja de lado la práctica.',
        'Elige una señal de cansancio que te haría omitir el ejercicio.',
        'Ensaya tu decisión «Si siento cansancio, vuelvo a dormir».',
      ],
      reflectionPrompt: '¿En qué situación elegirías seguir durmiendo?',
    },
  },
  de: {
    chooseDay: 'Tagsüber vorbereiten',
    chooseAwakening: 'Ich bin gerade von selbst aufgewacht',
    objective: 'Mit diesen drei Schritten kannst du die Einheit tagsüber abschließen.',
    caution: 'Es wird kein Wecker gestellt und kein nächtlicher Versuch erfasst.',
    'mild-06': {
      title: 'Übe deinen Vorsatz am Tag',
      steps: [
        'Wähle eine vertraute Szene und stell dir ein überraschendes Detail vor.',
        'Stell dir das Detail noch einmal vor und sage dir einmal „Ich träume“.',
        'Lass die Szene verblassen und achte wieder auf deine Umgebung.',
      ],
      reflectionPrompt: 'Welches Detail könnte dir helfen, einen Traum zu erkennen?',
    },
    'ssild-06': {
      title: 'Ein Zyklus am Tag',
      steps: [
        'Nimm mit offenen Augen eine Farbe in deiner Umgebung wahr.',
        'Höre ein paar Sekunden lang auf ein vertrautes Geräusch.',
        'Spüre deine Füße auf dem Boden und lass die Aufmerksamkeit wieder los.',
      ],
      reflectionPrompt: 'Welche Sinneswahrnehmung fiel dir am leichtesten?',
    },
    'wbtb-05': {
      title: 'Die Nacht tagsüber vorbereiten',
      steps: [
        'Stell dir vor, du schläfst die Nacht durch. Lass die Übung aus.',
        'Wähle ein Anzeichen für Müdigkeit, bei dem du auf die Übung verzichtest.',
        'Übe deinen Entschluss „Wenn ich müde bin, schlafe ich weiter“.',
      ],
      reflectionPrompt: 'Wann würdest du dich fürs Weiterschlafen entscheiden?',
    },
  },
  it: {
    chooseDay: 'Prepararsi di giorno',
    chooseAwakening: 'Il mio risveglio è stato spontaneo',
    objective: 'Questi tre passaggi diurni bastano per completare la sessione.',
    caution: 'Non viene impostata alcuna sveglia né registrato un tentativo notturno.',
    'mild-06': {
      title: 'Prova l’intenzione di giorno',
      steps: [
        'Scegli una scena familiare e immagina un dettaglio sorprendente.',
        'Visualizza di nuovo quel dettaglio e ripeti una volta «Sto sognando».',
        'Lascia svanire la scena e riporta l’attenzione a ciò che ti circonda.',
      ],
      reflectionPrompt: 'Quale dettaglio potrebbe aiutarti a riconoscere un sogno?',
    },
    'ssild-06': {
      title: 'Un ciclo di giorno',
      steps: [
        'Con gli occhi aperti, osserva un colore intorno a te.',
        'Ascolta un suono familiare per qualche secondo.',
        'Senti i piedi a terra e lascia andare l’attenzione.',
      ],
      reflectionPrompt: 'Quale senso è stato più facile notare?',
    },
    'wbtb-05': {
      title: 'Prepara la notte di giorno',
      steps: [
        'Immagina di dormire tutta la notte senza interruzioni. Lascia da parte la pratica.',
        'Scegli un segnale di stanchezza che ti farebbe rinunciare all’esercizio.',
        'Ripeti la tua decisione «Se sento stanchezza, torno a dormire».',
      ],
      reflectionPrompt: 'In quale situazione sceglieresti di continuare a dormire?',
    },
  },
};

// Both variants teach the same lesson. Only its explicit completion is persisted.
export function getLucidDaytimePreparation(session: LucidProgramSession, locale: LucidLocale) {
  const { id } = session;
  if (id !== 'mild-06' && id !== 'ssild-06' && id !== 'wbtb-05') return null;
  const copy = DAYTIME[locale];
  return {
    chooseDay: copy.chooseDay,
    chooseAwakening: copy.chooseAwakening,
    session: {
      ...session,
      ...copy[id],
      durationMinutes: 2,
      objective: copy.objective,
      caution: copy.caution,
    },
  };
}
