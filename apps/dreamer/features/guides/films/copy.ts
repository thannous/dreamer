import type { DreamGuideLanguage } from '@/apps/dreamer/features/guides/types';

export type FilmId = 'memory' | 'meaning' | 'patterns';

export type FilmCopy = {
  section: string;
  nextDream: string;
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
    cues: [string, string, string, string];
    action: string;
  }>;
};

const FILM_COPY: Record<DreamGuideLanguage, FilmCopy> = {
  fr: {
    nextDream: 'Au prochain réveil, note ce qui te semble familier.',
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
        cues: [
          'Au réveil, l’image du rêve s’efface dans la brume.',
          'Il te reste trois mots. Phare, mer, calme.',
          'Note le premier détail qui te revient.',
          'Si d’autres images reviennent, ajoute-les plus tard.',
        ],
        action: 'Noter un détail',
      },
      meaning: {
        title: 'Les deux visages de la mer',
        cues: [
          'La mer est calme. Tu te laisses porter.',
          'La tempête éclate. Les vagues te font peur.',
          'Une même image peut éveiller des émotions différentes.',
          'Quel souvenir cette mer réveille-t-elle en toi ?',
        ],
        action: 'Explorer les rêves d’eau',
      },
      patterns: {
        title: 'Le phare qui revient',
        cues: [
          'Une nuit, le phare est loin. Tu crains de te perdre.',
          'Une autre nuit, sa lumière toute proche te rassure.',
          'Le même phare relie ces deux rêves. Ton émotion change.',
          'Relis deux de tes rêves. Qu’est-ce qui a changé ?',
        ],
        action: 'Relire mon journal',
      },
    },
  },
  en: {
    nextDream: 'Next time you wake, write down what feels familiar.',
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
        cues: [
          'As you wake, the dream fades into the mist.',
          'Three words linger. Lighthouse, sea, calm.',
          'Write down the first detail that comes to mind.',
          'If more images come back, add them later.',
        ],
        action: 'Write down a detail',
      },
      meaning: {
        title: 'Two sides of the sea',
        cues: [
          'The sea is calm. You let yourself float.',
          'A storm breaks. The waves frighten you.',
          'The same image can stir different feelings.',
          'What memory does this sea bring back for you?',
        ],
        action: 'Explore dreams about water',
      },
      patterns: {
        title: 'The lighthouse returns',
        cues: [
          'One night, the lighthouse is far away. You fear getting lost.',
          'Another night, its light is close and you feel safe.',
          'The same lighthouse connects both dreams. Your feelings change.',
          'Read two of your dreams again. What changed?',
        ],
        action: 'Reread my journal',
      },
    },
  },
  es: {
    nextDream: 'Al despertar, anota lo que te resulte familiar.',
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
        cues: [
          'Al despertar, el sueño se desvanece entre la niebla.',
          'Te quedan tres palabras. Faro, mar, calma.',
          'Anota el primer detalle que recuerdes.',
          'Si vuelves a recordar otras imágenes, añádelas más tarde.',
        ],
        action: 'Anotar un detalle',
      },
      meaning: {
        title: 'Las dos caras del mar',
        cues: [
          'El mar está en calma. Te dejas llevar.',
          'Estalla la tormenta. Las olas te dan miedo.',
          'Una misma imagen puede despertar emociones distintas.',
          'Y a ti, ¿qué recuerdo te trae este mar?',
        ],
        action: 'Explorar los sueños con agua',
      },
      patterns: {
        title: 'El faro que vuelve',
        cues: [
          'Una noche, el faro está lejos. Temes perderte.',
          'Otra noche, su luz está cerca y te tranquiliza.',
          'El mismo faro une los dos sueños. Cambia lo que sientes.',
          'Vuelve a leer dos de tus sueños. ¿Qué ha cambiado?',
        ],
        action: 'Releer mi diario',
      },
    },
  },
  de: {
    nextDream: 'Notiere beim nächsten Aufwachen, was dir vertraut vorkommt.',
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
        cues: [
          'Beim Aufwachen verschwindet dein Traum im Nebel.',
          'Drei Worte bleiben. Leuchtturm, Meer, Ruhe.',
          'Schreib das erste Detail auf, das dir einfällt.',
          'Wenn weitere Bilder auftauchen, ergänze sie später.',
        ],
        action: 'Ein Detail notieren',
      },
      meaning: {
        title: 'Zwei Seiten des Meeres',
        cues: [
          'Das Meer ist ruhig. Du lässt dich treiben.',
          'Ein Sturm zieht auf. Die Wellen machen dir Angst.',
          'Dasselbe Bild kann verschiedene Gefühle wecken.',
          'Welche Erinnerung weckt dieses Meer in dir?',
        ],
        action: 'Träume über Wasser erkunden',
      },
      patterns: {
        title: 'Der Leuchtturm kehrt zurück',
        cues: [
          'Der Leuchtturm ist fern. Du hast Angst, dich zu verirren.',
          'In einer anderen Nacht ist sein Licht nah und beruhigt dich.',
          'Der Leuchtturm bleibt derselbe. Dein Gefühl ändert sich.',
          'Lies zwei deiner Träume noch einmal. Was hat sich verändert?',
        ],
        action: 'Mein Tagebuch lesen',
      },
    },
  },
  it: {
    nextDream: 'Al prossimo risveglio, annota ciò che ti sembra familiare.',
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
        cues: [
          'Al risveglio, il sogno svanisce nella nebbia.',
          'Ti restano tre parole. Faro, mare, calma.',
          'Annota il primo dettaglio che ti torna in mente.',
          'Se riaffiorano altre immagini, aggiungile più tardi.',
        ],
        action: 'Annota un dettaglio',
      },
      meaning: {
        title: 'I due volti del mare',
        cues: [
          'Il mare è calmo. Ti lasci cullare.',
          'Scoppia la tempesta. Le onde ti fanno paura.',
          'La stessa immagine può suscitare emozioni diverse.',
          'E a te, quale ricordo fa riaffiorare questo mare?',
        ],
        action: 'Esplora i sogni sull’acqua',
      },
      patterns: {
        title: 'Il faro che ritorna',
        cues: [
          'Una notte, il faro è lontano. Hai paura di perderti.',
          'Un’altra notte, la sua luce è vicina e ti rassicura.',
          'Lo stesso faro unisce i due sogni. Cambia ciò che provi.',
          'Rileggi due dei tuoi sogni. Che cosa è cambiato?',
        ],
        action: 'Rileggi il diario',
      },
    },
  },
  pt: {
    nextDream: 'Na próxima vez que acordar, anote o que parece familiar.',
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
        cues: [
          'Ao acordar, o sonho se desfaz na neblina.',
          'Sobram três palavras. Farol, mar, calma.',
          'Anote o primeiro detalhe que vier à mente.',
          'Se outras imagens voltarem, anote cada uma mais tarde.',
        ],
        action: 'Anotar um detalhe',
      },
      meaning: {
        title: 'As duas faces do mar',
        cues: [
          'O mar está calmo. Você se deixa levar.',
          'Começa uma tempestade. As ondas dão medo.',
          'A mesma imagem pode despertar emoções diferentes.',
          'E você, que lembrança esse mar traz à sua mente?',
        ],
        action: 'Explorar sonhos com água',
      },
      patterns: {
        title: 'O farol que volta',
        cues: [
          'Numa noite, o farol está longe. Você tem medo de se perder.',
          'Em outra noite, a luz dele está perto e traz alívio.',
          'O mesmo farol liga os dois sonhos. O que você sente muda.',
          'Releia dois dos seus sonhos. O que mudou?',
        ],
        action: 'Reler meu diário',
      },
    },
  },
};

export function getFilmCopy(language: DreamGuideLanguage): FilmCopy {
  return FILM_COPY[language] ?? FILM_COPY.en;
}
