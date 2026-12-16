import type { DreamGuideLanguage } from '@/apps/dreamer/features/guides/types';

export type FilmId = 'memory' | 'meaning' | 'patterns';

export type FilmCopy = {
  section: string;
  scene: string;
  nextDream: string;
  captureHints: Record<'memory' | 'patterns', string>;
  compare: string;
  openJournal: string;
  play: string;
  pause: string;
  replay: string;
  previous: string;
  next: string;
  close: string;
  transcript: string;
  watch: string;
  still: string;
  films: Record<FilmId, {
    title: string;
    question: string;
    cues: [string, string, string, string];
    action: string;
  }>;
};

const FILM_COPY: Record<DreamGuideLanguage, FilmCopy> = {
  fr: {
    scene: 'Scène',
    nextDream: 'Au prochain réveil, note ce qui te semble familier.',
    captureHints: {
      memory: 'Un lieu, un mot, une sensation… Que te reste-t-il du rêve ?',
      patterns: 'Quel détail de ce rêve te semble familier ?',
    },
    compare: 'Un détail revient-il ? As-tu ressenti la même chose les deux fois ?',
    openJournal: 'Ouvrir mon journal',
    section: 'Trois films sur les rêves',
    play: 'Lire',
    pause: 'Mettre en pause',
    replay: 'Revoir le film',
    previous: 'Scène précédente',
    next: 'Scène suivante',
    close: 'Fermer',
    transcript: 'Lire le texte',
    watch: 'Revenir au film',
    still: 'L’animation est indisponible. Tu peux lire le texte du film.',
    films: {
      memory: {
        title: 'Un rêve qui s’efface',
        question: 'Comment retenir un rêve au réveil ?',
        cues: [
          'Au réveil, le phare disparaît dans la brume.',
          'Il te reste trois mots. Phare, mer, calme.',
          'Note le premier détail qui te revient.',
          'Tu pourras compléter ton récit plus tard.',
        ],
        action: 'Noter un détail',
      },
      meaning: {
        title: 'Les deux visages de la mer',
        question: 'Que signifie l’eau dans mes rêves ?',
        cues: [
          'La mer est calme. Tu te laisses porter.',
          'La tempête éclate. Les vagues te font peur.',
          'Pour comprendre une image, pars de ton émotion.',
          'Quel souvenir cette mer réveille-t-elle en toi ?',
        ],
        action: 'Explorer les rêves d’eau',
      },
      patterns: {
        title: 'Le phare qui revient',
        question: 'Qu’est-ce qui revient dans mes rêves ?',
        cues: [
          'Une nuit, le phare est loin. Tu crains de te perdre.',
          'Une autre nuit, sa lumière toute proche te rassure.',
          'Le phare revient. La peur laisse place au calme.',
          'Relis deux rêves. Un lieu ou un objet revient-il ?',
        ],
        action: 'Comparer mes deux derniers rêves',
      },
    },
  },
  en: {
    scene: 'Scene',
    nextDream: 'Next time you wake, write down what feels familiar.',
    captureHints: {
      memory: 'A place, a word, a feeling… What do you remember?',
      patterns: 'What detail in this dream feels familiar?',
    },
    compare: 'Does a detail come up again? Did you feel the same way both times?',
    openJournal: 'Open my journal',
    section: 'Three films about dreams',
    play: 'Play',
    pause: 'Pause',
    replay: 'Watch again',
    previous: 'Previous scene',
    next: 'Next scene',
    close: 'Close',
    transcript: 'Read the transcript',
    watch: 'Back to the film',
    still: 'The animation is unavailable. You can read the transcript.',
    films: {
      memory: {
        title: 'A fading dream',
        question: 'How can I remember a dream when I wake up?',
        cues: [
          'As you wake, the lighthouse fades into the mist.',
          'Three words linger. Lighthouse, sea, calm.',
          'Write down the first detail that comes to mind.',
          'You can fill in the rest later.',
        ],
        action: 'Write down a detail',
      },
      meaning: {
        title: 'Two sides of the sea',
        question: 'What does water mean in my dreams?',
        cues: [
          'The sea is calm. You let yourself float.',
          'A storm breaks. The waves frighten you.',
          'To explore an image, start with how you felt.',
          'What memory does this sea bring back for you?',
        ],
        action: 'Explore dreams about water',
      },
      patterns: {
        title: 'The lighthouse returns',
        question: 'What keeps coming up in my dreams?',
        cues: [
          'One night, the lighthouse is far away. You fear getting lost.',
          'Another night, its light is close and you feel safe.',
          'The lighthouse is back. Fear has given way to calm.',
          'Read two dreams again. Do they share a place or an object?',
        ],
        action: 'Compare my last two dreams',
      },
    },
  },
  es: {
    scene: 'Escena',
    nextDream: 'Al despertar, anota lo que te resulte familiar.',
    captureHints: {
      memory: 'Un lugar, una palabra, una sensación… ¿Qué recuerdas del sueño?',
      patterns: '¿Qué detalle de este sueño te resulta familiar?',
    },
    compare: '¿Se repite algún detalle? ¿Sentiste lo mismo las dos veces?',
    openJournal: 'Abrir mi diario',
    section: 'Tres cortos sobre los sueños',
    play: 'Reproducir',
    pause: 'Pausar',
    replay: 'Volver a ver',
    previous: 'Escena anterior',
    next: 'Escena siguiente',
    close: 'Cerrar',
    transcript: 'Leer el texto',
    watch: 'Volver al corto',
    still: 'La animación no está disponible. Puedes leer el texto del corto.',
    films: {
      memory: {
        title: 'Un sueño que se desvanece',
        question: '¿Cómo recordar un sueño al despertar?',
        cues: [
          'Al despertar, el faro se pierde entre la niebla.',
          'Te quedan tres palabras. Faro, mar, calma.',
          'Anota el primer detalle que recuerdes.',
          'Puedes completar el relato más tarde.',
        ],
        action: 'Anotar un detalle',
      },
      meaning: {
        title: 'Las dos caras del mar',
        question: '¿Qué significa el agua en mis sueños?',
        cues: [
          'El mar está en calma. Te dejas llevar.',
          'Estalla la tormenta. Las olas te dan miedo.',
          'Para entender una imagen, empieza por lo que sentiste.',
          'Y a ti, ¿qué recuerdo te trae este mar?',
        ],
        action: 'Explorar los sueños con agua',
      },
      patterns: {
        title: 'El faro que vuelve',
        question: '¿Qué se repite en mis sueños?',
        cues: [
          'Una noche, el faro está lejos. Temes perderte.',
          'Otra noche, su luz está cerca y te tranquiliza.',
          'El faro vuelve. El miedo da paso a la calma.',
          'Relee dos sueños. ¿Se repite algún lugar u objeto?',
        ],
        action: 'Comparar mis dos últimos sueños',
      },
    },
  },
  de: {
    scene: 'Szene',
    nextDream: 'Notiere beim nächsten Aufwachen, was dir vertraut vorkommt.',
    captureHints: {
      memory: 'Ein Ort, ein Wort, ein Gefühl… Was ist dir vom Traum geblieben?',
      patterns: 'Welches Detail in diesem Traum kommt dir vertraut vor?',
    },
    compare: 'Wiederholt sich ein Detail? Hast du dich beide Male gleich gefühlt?',
    openJournal: 'Mein Tagebuch öffnen',
    section: 'Drei Filme über Träume',
    play: 'Abspielen',
    pause: 'Pausieren',
    replay: 'Noch einmal ansehen',
    previous: 'Vorige Szene',
    next: 'Nächste Szene',
    close: 'Schließen',
    transcript: 'Text lesen',
    watch: 'Zurück zum Film',
    still: 'Die Animation ist nicht verfügbar. Du kannst den Text zum Film lesen.',
    films: {
      memory: {
        title: 'Ein Traum verblasst',
        question: 'Wie merke ich mir einen Traum beim Aufwachen?',
        cues: [
          'Beim Aufwachen verschwindet der Leuchtturm im Nebel.',
          'Drei Worte bleiben. Leuchtturm, Meer, Ruhe.',
          'Schreib das erste Detail auf, das dir einfällt.',
          'Den Rest kannst du später ergänzen.',
        ],
        action: 'Ein Detail notieren',
      },
      meaning: {
        title: 'Zwei Seiten des Meeres',
        question: 'Was bedeutet Wasser in meinen Träumen?',
        cues: [
          'Das Meer ist ruhig. Du lässt dich treiben.',
          'Ein Sturm zieht auf. Die Wellen machen dir Angst.',
          'Überlege zuerst, wie du dich bei diesem Bild gefühlt hast.',
          'Welche Erinnerung weckt dieses Meer in dir?',
        ],
        action: 'Träume über Wasser erkunden',
      },
      patterns: {
        title: 'Der Leuchtturm kehrt zurück',
        question: 'Was wiederholt sich in meinen Träumen?',
        cues: [
          'Der Leuchtturm ist fern. Du hast Angst, dich zu verirren.',
          'In einer anderen Nacht ist sein Licht nah und beruhigt dich.',
          'Der Leuchtturm ist wieder da. Die Angst weicht der Ruhe.',
          'Lies zwei Träume. Kommt ein Ort oder Gegenstand in beiden vor?',
        ],
        action: 'Letzte zwei Träume vergleichen',
      },
    },
  },
  it: {
    scene: 'Scena',
    nextDream: 'Al prossimo risveglio, annota ciò che ti sembra familiare.',
    captureHints: {
      memory: 'Un luogo, una parola, una sensazione… Cosa ricordi del sogno?',
      patterns: 'Quale dettaglio di questo sogno ti sembra familiare?',
    },
    compare: 'Un dettaglio si ripete? Hai provato la stessa emozione entrambe le volte?',
    openJournal: 'Apri il diario',
    section: 'Tre corti sui sogni',
    play: 'Riproduci',
    pause: 'Metti in pausa',
    replay: 'Rivedi il corto',
    previous: 'Scena precedente',
    next: 'Scena successiva',
    close: 'Chiudi',
    transcript: 'Leggi il testo',
    watch: 'Torna al corto',
    still: 'L’animazione non è disponibile. Puoi leggere il testo del corto.',
    films: {
      memory: {
        title: 'Un sogno che svanisce',
        question: 'Come ricordare un sogno al risveglio?',
        cues: [
          'Al risveglio, il faro svanisce nella nebbia.',
          'Ti restano tre parole. Faro, mare, calma.',
          'Annota il primo dettaglio che ti torna in mente.',
          'Puoi completare il racconto più tardi.',
        ],
        action: 'Annota un dettaglio',
      },
      meaning: {
        title: 'I due volti del mare',
        question: 'Che cosa significa l’acqua nei miei sogni?',
        cues: [
          'Il mare è calmo. Ti lasci cullare.',
          'Scoppia la tempesta. Le onde ti fanno paura.',
          'Per capire un’immagine, parti da ciò che hai provato.',
          'E a te, quale ricordo fa riaffiorare questo mare?',
        ],
        action: 'Esplora i sogni sull’acqua',
      },
      patterns: {
        title: 'Il faro che ritorna',
        question: 'Cosa si ripete nei miei sogni?',
        cues: [
          'Una notte, il faro è lontano. Hai paura di perderti.',
          'Un’altra notte, la sua luce è vicina e ti rassicura.',
          'Il faro ritorna. La paura lascia spazio alla calma.',
          'Rileggi due sogni. Ritrovi lo stesso luogo o oggetto?',
        ],
        action: 'Confronta gli ultimi due sogni',
      },
    },
  },
  pt: {
    scene: 'Cena',
    nextDream: 'Na próxima vez que acordar, anote o que parece familiar.',
    captureHints: {
      memory: 'Um lugar, uma palavra, uma sensação… Do que você se lembra?',
      patterns: 'Que detalhe desse sonho parece familiar?',
    },
    compare: 'Algum detalhe se repete? Você sentiu a mesma coisa nas duas vezes?',
    openJournal: 'Abrir meu diário',
    section: 'Três curtas sobre sonhos',
    play: 'Reproduzir',
    pause: 'Pausar',
    replay: 'Assistir de novo',
    previous: 'Cena anterior',
    next: 'Próxima cena',
    close: 'Fechar',
    transcript: 'Ler o texto',
    watch: 'Voltar ao curta',
    still: 'A animação está indisponível. Você pode ler o texto do curta.',
    films: {
      memory: {
        title: 'Um sonho que se apaga',
        question: 'Como lembrar de um sonho ao acordar?',
        cues: [
          'Ao acordar, o farol desaparece na neblina.',
          'Sobram três palavras. Farol, mar, calma.',
          'Anote o primeiro detalhe que vier à mente.',
          'Você pode completar o relato mais tarde.',
        ],
        action: 'Anotar um detalhe',
      },
      meaning: {
        title: 'As duas faces do mar',
        question: 'O que a água significa nos meus sonhos?',
        cues: [
          'O mar está calmo. Você se deixa levar.',
          'Começa uma tempestade. As ondas dão medo.',
          'Para entender uma imagem, comece pelo que você sentiu.',
          'E você, que lembrança esse mar traz à sua mente?',
        ],
        action: 'Explorar sonhos com água',
      },
      patterns: {
        title: 'O farol que volta',
        question: 'O que se repete nos meus sonhos?',
        cues: [
          'Numa noite, o farol está longe. Você tem medo de se perder.',
          'Em outra noite, a luz dele está perto e traz alívio.',
          'O farol volta. O medo dá lugar à calma.',
          'Releia dois sonhos. Algum lugar ou objeto se repete?',
        ],
        action: 'Comparar meus dois últimos sonhos',
      },
    },
  },
};

export function getFilmCopy(language: DreamGuideLanguage): FilmCopy {
  return FILM_COPY[language] ?? FILM_COPY.en;
}
