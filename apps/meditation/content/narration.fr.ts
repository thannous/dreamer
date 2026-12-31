import type { NarrationLocale } from './narration.types';

export const fr: NarrationLocale = {
  language: 'fr',
  labels: {
    voice: 'Voix de synthèse',
    voiceHint: 'Lit le texte à l’écran. La voix s’arrête en quittant le lecteur.',
    searching: 'Recherche de voix…',
    unavailable: 'Voix indisponible. Le texte reste à l’écran.',
    fullText: 'Texte intégral',
    close: 'Fermer',
  },
  practices: {
    'sleep-descent': [
      'Trouve une position où ton dos peut se déposer. Laisse passer un souffle ordinaire.',
      'Où sens-tu l’air sortir le plus nettement ? Aux narines, peut-être, ou sous les côtes.',
      'Laisse l’air revenir de lui-même. Suis son chemin jusqu’au bout de l’expiration.',
      'Si c’est agréable, donne à l’air un peu plus de temps pour sortir.',
      'Écoute le petit silence au bout du souffle. Inutile de le prolonger.',
      'À chaque expiration, laisse un peu plus de poids au matelas.',
      'Les pensées peuvent rester à distance, comme des lumières au bas d’une colline.',
      'Laisse maintenant le souffle trouver sa propre longueur. Tu peux t’endormir.',
    ],
    'sleep-quick-fall': [
      'Remarque le creux que ta tête dessine dans l’oreiller.',
      'Sens la fraîcheur du tissu sur une joue ou derrière la nuque.',
      'Laisse tes yeux se reposer sous les paupières, comme au fond de deux petites barques.',
      'Quand une pensée passe, reviens à la douceur du tissu.',
      'Confie aussi à l’oreiller le poids de ta mâchoire.',
      'La nuit peut prendre le relais. Il n’y a plus rien à suivre.',
    ],
    'stress-shoulders': [
      'Cherche un appui pour tes avant-bras. Laisse tes mains ouvertes ou repliées.',
      'Remarque la distance entre chaque épaule et l’oreille du même côté.',
      'En soufflant, laisse une épaule descendre de quelques millimètres, si elle le veut bien.',
      'Accorde maintenant la même attention à l’autre épaule.',
      'Imagine que tes coudes pèsent un peu plus lourd. Observe ce qui change dans la nuque.',
      'Garde cet appui en reprenant doucement ton activité.',
    ],
    'stress-unclench': [
      'Pose les mains là où elles ont le moins d’effort à faire.',
      'Porte attention aux dents du fond. Peuvent-elles laisser passer un fil d’air entre elles ?',
      'Laisse le bout de la langue trouver sa place. Remarque la forme de tes joues.',
      'Sens le pouce d’une main. Laisse-le s’écarter légèrement de l’index.',
      'Visite l’autre main. Laisse chaque doigt reposer sur ce qui le porte.',
      'Plus bas, sens le tissu contre le ventre. Donne-lui de la place pour bouger.',
      'Parcours à nouveau ces trois endroits. La bouche, les mains, le ventre.',
      'Choisis le geste le plus simple à retrouver au fil de la journée.',
    ],
    'focus-morning': [
      'Regarde la lumière du matin se poser sur un objet proche.',
      'Suis des yeux une seule de ses lignes, d’un bout à l’autre.',
      'Quelle petite chose mérite le premier moment de ta journée ?',
      'Imagine le tout premier geste. Ouvrir un carnet, remplir un verre, pousser une porte.',
      'Laisse les autres tâches attendre le temps de quelques respirations.',
      'Reviens à la lumière dans la pièce. Fais ce premier geste à ton rythme.',
    ],
    'focus-one-thing': [
      'Choisis un endroit où tu sens le souffle avec facilité.',
      'Reste là pour une seule respiration, du début à la fin.',
      'Sur le souffle suivant, remarque ce qui change à cet endroit précis.',
      'Si une pensée t’emmène ailleurs, dis intérieurement « ici » et reviens au même point.',
      'Observe le moment où l’air change de direction.',
      'À chaque distraction, recommence avec un seul souffle. Ce retour fait partie de la pratique.',
      'Élargis l’attention aux sons de la pièce, tout en gardant ce point de repère.',
      'Emporte ce geste de retour dans ta prochaine activité.',
    ],
    'anxiety-ground': [
      'Prends appui sur le sol ou le lit. Repère un premier contact, sous un talon par exemple.',
      'Cherche un deuxième point, de l’autre côté du corps.',
      'Pour le troisième, sens le poids du bassin sur son support.',
      'Un quatrième contact peut se trouver sous une paume. Le toucher est-il chaud ou frais ?',
      'Trouve un cinquième appui à ta guise, même très léger.',
      'Garde le contact le plus net et regarde tranquillement autour de toi.',
    ],
    'anxiety-wave': [
      'Choisis un repère stable dans la pièce. Un coin de fenêtre, peut-être.',
      'Sens le support sous ton corps. Tu peux revenir à ce contact à tout moment.',
      'Si cela te convient, remarque une sensation légère dans une main.',
      'Observe ses contours. Où commence-t-elle à devenir moins nette ?',
      'Comme l’eau sur le sable, une sensation peut avancer, se retirer ou rester un temps au même endroit.',
      'Retrouve des yeux ton repère dans la pièce. Laisse la main tranquille.',
      'Sens à nouveau le poids du corps. Prends autant de place qu’il te faut.',
      'Pour finir, choisis un son proche et écoute-le quelques instants.',
    ],
    'gratitude-three': [
      'Retrouve un tout petit plaisir de la journée. Un goût, une couleur, un son.',
      'Laisse revenir un détail de ce premier moment. Quelle lumière faisait-il ?',
      'Un deuxième souvenir se présente-t-il ? Un geste simple suffit.',
      'Cherche un troisième instant, peut-être quelque chose de si familier que tu le remarques à peine.',
      'Retiens celui de ces moments qui revient le plus facilement. Un seul suffit.',
      'Donne-lui un nom de quelques mots pour le retrouver ce soir.',
    ],
    'gratitude-people': [
      'Pense à quelqu’un dont la présence t’a fait du bien, même brièvement.',
      'Choisis une scène précise où cette personne a fait quelque chose pour toi.',
      'Où étais-tu ? Laisse le décor revenir autour de toi.',
      'Retrouve un détail du geste, comme le mouvement d’une main ou le ton d’une voix.',
      'Que t’a permis ce geste, dans les minutes qui ont suivi ?',
      'Formule un merci avec tes propres mots, aussi court que tu veux.',
      'Garde ces mots pour toi, ou imagine les dire un jour à cette personne.',
      'Reviens aux sons autour de toi. Laisse le souvenir s’éloigner doucement.',
    ],
    'dream-threshold': [
      'Installe-toi pour la nuit. Sens où les couvertures touchent ton corps.',
      'Laisse les bruits de la pièce se mêler à ceux du dehors.',
      'Derrière les paupières, remarque une nuance de lumière ou d’ombre.',
      'Une forme peut apparaître, comme un dessin dans les nuages. Laisse-la changer.',
      'Si rien ne se dessine, reste simplement avec la couleur du fond.',
      'Suis de loin le passage des images, comme depuis le quai d’une gare.',
      'Laisse les contours se brouiller. Tu n’as rien à retenir.',
      'Le prochain paysage peut venir en rêve. Repose-toi.',
    ],
    'dream-recall': [
      'Au réveil, reste dans ta position quelques instants, si elle te convient.',
      'Quelle trace de la nuit est encore là ? Une humeur peut suffire.',
      'Si une image revient, choisis un détail au bord de la scène.',
      'Que se passait-il juste avant ? Laisse venir ce qui veut bien revenir.',
      'Donne un titre à ce fragment, même si ce n’est qu’une couleur.',
      'Quand tu voudras, tu pourras noter ces quelques mots.',
    ],
  },
  stories: {
    'story-forest': [
      {
        title: 'Une feuille pliée',
        lines: [
          'À la lisière du bois, Lina tenait le plus petit bureau de poste du pays. Une seule boîte, à hauteur d’écureuil.',
          'Chaque soir, elle y trouvait des feuilles de hêtre pliées en deux. Les arbres s’écrivaient à la pointe d’une épine.',
          'Ce soir-là, une enveloppe portait pour seule adresse un petit dessin. Trois étoiles au fond d’une tasse.',
        ],
      },
      {
        title: 'La tournée du soir',
        lines: [
          'Lina glissa la lettre dans sa poche et partit avec sa lanterne. Le sentier sentait le pain chaud et la résine.',
          'Au vieux chêne, elle remit des nouvelles des glands du vallon. Puis elle lui montra le dessin.',
          'Le chêne inclina une branche vers la rivière. Là-bas, lui souffla-t-il, on boit parfois le ciel.',
        ],
      },
      {
        title: 'Les tasses du bois',
        lines: [
          'Après la pluie, chaque souche avait sa tasse. Lina en trouva une pleine de mousse, une autre pleine de noisettes.',
          'Dans la troisième dormait un escargot. Elle baissa la lanterne pour ne pas le réveiller.',
          'Alors, tout près de l’eau, une étoile se posa dans le creux d’un jeune saule. Puis deux autres.',
        ],
      },
      {
        title: 'La première lettre',
        lines: [
          'Lina posa l’enveloppe sur l’écorce. Le saule la déplia si doucement que les trois étoiles restèrent à leur place.',
          'C’était une invitation des grands arbres. Dès cette nuit, le petit saule pouvait joindre sa voix à leur chanson.',
          'Il essaya une note. Une seule feuille vibra, puis toutes les autres trouvèrent le ton.',
        ],
      },
      {
        title: 'Le chemin du retour',
        lines: [
          'Sur le chemin de la maison, Lina entendit la nouvelle note voyager de branche en branche.',
          'Elle rangea son sac, éteignit la lanterne et laissa la fenêtre entrouverte, juste de la largeur d’une feuille.',
          'Toute la nuit, la chanson entra par cette petite ouverture. Et dans le creux du saule, trois étoiles veillèrent.',
        ],
      },
    ],
    'story-tide': [
      {
        title: 'Un carré de bleu',
        lines: [
          'À l’heure où le port devenait mauve, Noé trouva dans son tiroir une vieille carte de la baie.',
          'Il en plia les coins comme sa grand-mère le lui avait appris. Bientôt, une barque de papier tenait dans sa main.',
          'Sur sa voile, un point doré marquait une île minuscule. Du quai, Noé ne l’avait encore jamais vue.',
        ],
      },
      {
        title: 'La mise à l’eau',
        lines: [
          'À la dernière marche du port, Noé posa la barque sur une eau lisse comme du verre.',
          'La marée la poussa le long des maisons. Dans chaque fenêtre, quelqu’un allumait une lampe.',
          'Noé marcha à côté d’elle, une main sur la rambarde encore tiède de soleil.',
        ],
      },
      {
        title: 'Le passage étroit',
        lines: [
          'La barque passa sous une arche de pierre. Noé prit le petit escalier qui montait au-dessus.',
          'De l’autre côté, il retrouva la voile bleue entre deux bouées. Elle tournait lentement sur elle-même.',
          'Au même instant, la lumière du phare balaya la baie et s’attarda sur un rocher rond.',
        ],
      },
      {
        title: 'L’île de la carte',
        lines: [
          'À marée basse, le rocher sortait tout juste de l’eau. Une touffe d’herbe y formait une minuscule forêt.',
          'Noé reconnut la courbe dessinée sur la voile. Voilà donc l’île, à quelques pas de chez lui.',
          'Une mouette replia ses ailes sur le rivage de l’île. Tout le pays était habité.',
        ],
      },
      {
        title: 'La fenêtre du port',
        lines: [
          'Avec le retour de la marée, la barque revint doucement cogner contre la marche où Noé l’attendait.',
          'Il la déposa sur le rebord de sa fenêtre. Une goutte brillait encore à la pointe de la voile.',
          'Dans son lit, Noé ferma les yeux. Au loin, le phare éclairait tour à tour la mouette, la mer et ses rêves.',
        ],
      },
    ],
  },
};
