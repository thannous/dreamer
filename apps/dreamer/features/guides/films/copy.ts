import type { DreamGuideLanguage } from '@/apps/dreamer/features/guides/types';

export type FilmId = 'memory' | 'meaning' | 'patterns' | 'exam' | 'awakening';

export type FilmCopy = {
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
      exam: {
        title: 'Je repasse le bac, dix ans après',
        question: 'Qu’est-ce qui relie cette salle de classe à demain ?',
        cues: [
          'Dix ans après le bac, je suis à nouveau devant ma copie.',
          'La feuille reste blanche. La craie grince au tableau.',
          'C’est un feutre, maintenant. Je reconnais cette salle.',
          'C’est ici que je présente mon projet demain.',
        ],
        action: 'Poursuivre la lecture',
      },
      awakening: {
        title: 'Je me réveille deux fois',
        question: 'À quel instant est-ce que je comprends que je rêve ?',
        cues: [
          'J’ouvre les yeux. Le rideau bouge dans ma chambre.',
          'Je lis l’heure. 7 h 82. Je regarde encore.',
          'Mais oui, je rêve ! La chambre est toujours là.',
          'J’ouvre les yeux une seconde fois. Il est 7 h 12.',
        ],
        action: 'Poursuivre la lecture',
      },
      memory: {
        title: 'Un rêve qui s’efface',
        question: 'Quel détail de ce paysage aimerais-tu garder ?',
        cues: [
          'Regarde la côte. Quel détail attire ton regard ?',
          'La brume arrive. Dis tout bas ce que tu veux garder.',
          'Un seul mot suffit. Quel sentiment l’accompagne ?',
          'Ma note tient en trois mots. « Phare, mer, calme. » Et la tienne ?',
        ],
        action: 'Noter un détail',
      },
      meaning: {
        title: 'Les deux visages de la mer',
        question: 'Comment te sens-tu quand la mer change ?',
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
        question: 'Qu’est-ce qui change d’une nuit à l’autre ?',
        cues: [
          'Lundi, je nage vers le phare. J’ai peur de dériver.',
          'Jeudi, sa lumière vient jusqu’à ma chambre.',
          'Même phare, deux sensations. Cette fois, je suis calme.',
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
      exam: {
        title: 'Ten years later, another exam',
        question: 'What connects this classroom to tomorrow?',
        cues: [
          'Ten years after graduation, I’m sitting the exam again.',
          'My page is blank. Chalk squeaks on the board.',
          'Now it’s a marker. I know this room.',
          'This is where I present my project tomorrow.',
        ],
        action: 'Continue reading',
      },
      awakening: {
        title: 'Waking up twice',
        question: 'When do I realise I’m dreaming?',
        cues: [
          'I open my eyes. The curtain moves in my room.',
          'The clock reads 7:82. I look again.',
          'Of course, I’m dreaming! The room is still here.',
          'I open my eyes a second time. It’s 7:12.',
        ],
        action: 'Continue reading',
      },
      memory: {
        title: 'A fading dream',
        question: 'What would you like to remember from this landscape?',
        cues: [
          'Look at the coast. What catches your eye?',
          'The mist rolls in. Whisper what you want to keep.',
          'One word is enough. What feeling goes with it?',
          'My note is three words. “Lighthouse, sea, calm.” And yours?',
        ],
        action: 'Write down a detail',
      },
      meaning: {
        title: 'Two sides of the sea',
        question: 'How do you feel as the sea changes?',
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
        question: 'What changes from one night to the next?',
        cues: [
          'Monday. I swim towards the lighthouse, afraid I’ll drift away.',
          'Thursday. Its light reaches into my room.',
          'Same lighthouse, two feelings. This time I feel calm.',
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
      exam: {
        title: 'Diez años después, otro examen',
        question: '¿Qué une esta aula con el día de mañana?',
        cues: [
          'Diez años después de graduarme, vuelvo a hacer el examen.',
          'La hoja sigue en blanco. La tiza chirría en la pizarra.',
          'Ahora es un rotulador. Conozco esta sala.',
          'Aquí presentaré mi proyecto mañana.',
        ],
        action: 'Seguir leyendo',
      },
      awakening: {
        title: 'Me despierto dos veces',
        question: '¿En qué momento sé que estoy soñando?',
        cues: [
          'Abro los ojos. La cortina se mueve en mi habitación.',
          'El reloj marca las 7:82. Vuelvo a mirar.',
          '¡Claro, estoy soñando! La habitación sigue ahí.',
          'Abro los ojos por segunda vez. Son las 7:12.',
        ],
        action: 'Seguir leyendo',
      },
      memory: {
        title: 'Un sueño que se desvanece',
        question: '¿Qué detalle de este paisaje te gustaría recordar?',
        cues: [
          'Mira la costa. ¿Qué te llama la atención?',
          'Llega la niebla. Susurra lo que quieres recordar.',
          'Basta una palabra. ¿Qué emoción la acompaña?',
          'Mi nota tiene tres palabras. «Faro, mar, calma». ¿Y la tuya?',
        ],
        action: 'Anotar un detalle',
      },
      meaning: {
        title: 'Las dos caras del mar',
        question: '¿Cómo te sientes cuando cambia el mar?',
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
        question: '¿Qué cambia de una noche a otra?',
        cues: [
          'El lunes nado hacia el faro. Temo que me arrastre la corriente.',
          'El jueves su luz llega hasta mi habitación.',
          'El mismo faro, dos sensaciones. Esta vez siento calma.',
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
      exam: {
        title: 'Zehn Jahre später wieder Abitur',
        question: 'Was verbindet dieses Klassenzimmer mit dem morgigen Tag?',
        cues: [
          'Zehn Jahre nach dem Abi sitze ich wieder in der Prüfung.',
          'Mein Blatt bleibt leer. Die Kreide quietscht an der Tafel.',
          'Jetzt ist es ein Filzstift. Ich kenne diesen Raum.',
          'Hier stelle ich morgen mein Projekt vor.',
        ],
        action: 'Weiterlesen',
      },
      awakening: {
        title: 'Ich wache zweimal auf',
        question: 'Wann merke ich, dass ich träume?',
        cues: [
          'Ich öffne die Augen. Der Vorhang in meinem Zimmer bewegt sich.',
          'Die Uhr zeigt 7:82. Ich sehe noch einmal hin.',
          'Natürlich, ich träume! Das Zimmer ist noch da.',
          'Ich öffne die Augen zum zweiten Mal. Es ist 7:12 Uhr.',
        ],
        action: 'Weiterlesen',
      },
      memory: {
        title: 'Ein Traum verblasst',
        question: 'Was möchtest du von dieser Landschaft behalten?',
        cues: [
          'Schau auf die Küste. Was fällt dir auf?',
          'Nebel zieht auf. Flüstere, was du behalten möchtest.',
          'Ein Wort genügt. Welches Gefühl gehört dazu?',
          'Meine drei Wörter sind „Leuchtturm, Meer, Ruhe“. Und deine?',
        ],
        action: 'Ein Detail notieren',
      },
      meaning: {
        title: 'Zwei Seiten des Meeres',
        question: 'Wie fühlst du dich, wenn das Meer sich verändert?',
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
        question: 'Was verändert sich von einer Nacht zur nächsten?',
        cues: [
          'Montag. Ich schwimme zum Leuchtturm und fürchte abzutreiben.',
          'Donnerstag. Sein Licht fällt in mein Zimmer.',
          'Derselbe Leuchtturm, zwei Gefühle. Diesmal bin ich ruhig.',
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
      exam: {
        title: 'Di nuovo alla maturità, dieci anni dopo',
        question: 'Cosa lega questa classe alla giornata di domani?',
        cues: [
          'Dieci anni dopo la maturità sono di nuovo all’esame.',
          'Il foglio resta bianco. Il gesso stride sulla lavagna.',
          'Ora è un pennarello. Conosco questa sala.',
          'È qui che domani presenterò il mio progetto.',
        ],
        action: 'Continua a leggere',
      },
      awakening: {
        title: 'Mi sveglio due volte',
        question: 'Quando mi accorgo che sto sognando?',
        cues: [
          'Apro gli occhi. La tenda si muove nella mia stanza.',
          'L’orologio segna le 7:82. Guardo di nuovo.',
          'Ma certo, sto sognando! La stanza è ancora qui.',
          'Apro gli occhi una seconda volta. Sono le 7:12.',
        ],
        action: 'Continua a leggere',
      },
      memory: {
        title: 'Un sogno che svanisce',
        question: 'Quale dettaglio di questo paesaggio vorresti ricordare?',
        cues: [
          'Guarda la costa. Cosa attira la tua attenzione?',
          'Arriva la nebbia. Sussurra quello che vuoi ricordare.',
          'Basta una parola. Che emozione la accompagna?',
          'Il mio appunto è di tre parole. «Faro, mare, calma». E il tuo?',
        ],
        action: 'Annota un dettaglio',
      },
      meaning: {
        title: 'I due volti del mare',
        question: 'Cosa provi quando il mare cambia?',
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
        question: 'Cosa cambia da una notte all’altra?',
        cues: [
          'Lunedì nuoto verso il faro. Ho paura di andare alla deriva.',
          'Giovedì la sua luce entra nella mia stanza.',
          'Lo stesso faro, due sensazioni. Stavolta sento pace.',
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
      exam: {
        title: 'Dez anos depois, outra prova',
        question: 'O que liga esta sala de aula ao dia de amanhã?',
        cues: [
          'Dez anos depois de me formar, estou fazendo a prova de novo.',
          'A folha continua em branco. O giz chia na lousa.',
          'Agora é uma caneta. Eu conheço esta sala.',
          'É aqui que vou apresentar meu projeto amanhã.',
        ],
        action: 'Continuar a leitura',
      },
      awakening: {
        title: 'Acordo duas vezes',
        question: 'Em que momento percebo que estou sonhando?',
        cues: [
          'Abro os olhos. A cortina se mexe no meu quarto.',
          'O relógio marca 7h82. Olho de novo.',
          'É claro, estou sonhando! O quarto continua aqui.',
          'Abro os olhos pela segunda vez. São 7h12.',
        ],
        action: 'Continuar a leitura',
      },
      memory: {
        title: 'Um sonho que se apaga',
        question: 'Que detalhe desta paisagem você gostaria de guardar?',
        cues: [
          'Olhe para a costa. O que chama sua atenção?',
          'A névoa chega. Sussurre o que quer guardar.',
          'Uma palavra basta. Que sentimento vem com ela?',
          'Anotei três palavras. “Farol, mar, calma.” E você?',
        ],
        action: 'Anotar um detalhe',
      },
      meaning: {
        title: 'As duas faces do mar',
        question: 'Como você se sente quando o mar muda?',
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
        question: 'O que muda de uma noite para outra?',
        cues: [
          'Na segunda, nado até o farol. Tenho medo de ficar à deriva.',
          'Na quinta, a luz do farol chega até meu quarto.',
          'O mesmo farol, duas sensações. Desta vez sinto calma.',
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
