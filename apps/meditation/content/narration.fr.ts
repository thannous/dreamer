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
      'Trouvez une position où votre dos peut se déposer. Laissez passer un souffle ordinaire.',
      'Où sentez-vous l’air sortir le plus nettement ? Aux narines, peut-être, ou sous les côtes.',
      'Laissez l’air revenir de lui-même. Suivez son chemin jusqu’au bout de l’expiration.',
      'Si c’est agréable, donnez à l’air un peu plus de temps pour sortir.',
      'Écoutez le petit silence au bout du souffle. Inutile de le prolonger.',
      'À chaque expiration, laissez un peu plus de poids au matelas.',
      'Les pensées peuvent rester à distance, comme des lumières au bas d’une colline.',
      'Laissez maintenant le souffle trouver sa propre longueur. Vous pouvez vous endormir.',
    ],
    'sleep-quick-fall': [
      'Remarquez le creux que votre tête dessine dans l’oreiller.',
      'Sentez la fraîcheur du tissu sur une joue ou derrière la nuque.',
      'Laissez vos yeux se reposer sous les paupières, comme au fond de deux petites barques.',
      'Quand une pensée passe, revenez à la douceur du tissu.',
      'Confiez aussi à l’oreiller le poids de votre mâchoire.',
      'La nuit peut prendre le relais. Il n’y a plus rien à suivre.',
    ],
    'stress-shoulders': [
      'Cherchez un appui pour vos avant-bras. Laissez vos mains ouvertes ou repliées.',
      'Remarquez la distance entre chaque épaule et l’oreille du même côté.',
      'En soufflant, laissez une épaule descendre de quelques millimètres, si elle le veut bien.',
      'Accordez maintenant la même attention à l’autre épaule.',
      'Imaginez que vos coudes pèsent un peu plus lourd. Observez ce qui change dans la nuque.',
      'Gardez cet appui en reprenant doucement votre activité.',
    ],
    'stress-unclench': [
      'Posez les mains là où elles ont le moins d’effort à faire.',
      'Portez attention aux dents du fond. Peuvent-elles laisser passer un fil d’air entre elles ?',
      'Laissez le bout de la langue trouver sa place. Remarquez la forme de vos joues.',
      'Sentez le pouce d’une main. Laissez-le s’écarter légèrement de l’index.',
      'Visitez l’autre main. Laissez chaque doigt reposer sur ce qui le porte.',
      'Plus bas, sentez le tissu contre le ventre. Donnez-lui de la place pour bouger.',
      'Parcourez à nouveau ces trois endroits. La bouche, les mains, le ventre.',
      'Choisissez le geste le plus simple à retrouver au fil de la journée.',
    ],
    'focus-morning': [
      'Regardez la lumière du matin se poser sur un objet proche.',
      'Suivez des yeux une seule de ses lignes, d’un bout à l’autre.',
      'Quelle petite chose mérite le premier moment de votre journée ?',
      'Imaginez le tout premier geste. Ouvrir un carnet, remplir un verre, pousser une porte.',
      'Laissez les autres tâches attendre le temps de quelques respirations.',
      'Revenez à la lumière dans la pièce. Faites ce premier geste à votre rythme.',
    ],
    'focus-one-thing': [
      'Choisissez un endroit où vous sentez le souffle avec facilité.',
      'Restez là pour une seule respiration, du début à la fin.',
      'Sur le souffle suivant, remarquez ce qui change à cet endroit précis.',
      'Si une pensée vous emmène ailleurs, dites intérieurement « ici » et revenez au même point.',
      'Observez le moment où l’air change de direction.',
      'À chaque distraction, recommencez avec un seul souffle. Ce retour fait partie de la pratique.',
      'Élargissez l’attention aux sons de la pièce, tout en gardant ce point de repère.',
      'Emportez ce geste de retour dans votre prochaine activité.',
    ],
    'anxiety-ground': [
      'Prenez appui sur le sol ou le lit. Repérez un premier contact, sous un talon par exemple.',
      'Cherchez un deuxième point, de l’autre côté du corps.',
      'Pour le troisième, sentez le poids du bassin sur son support.',
      'Un quatrième contact peut se trouver sous une paume. Le toucher est-il chaud ou frais ?',
      'Trouvez un cinquième appui à votre guise, même très léger.',
      'Gardez le contact le plus net et regardez tranquillement autour de vous.',
    ],
    'anxiety-wave': [
      'Choisissez un repère stable dans la pièce. Un coin de fenêtre, peut-être.',
      'Sentez le support sous votre corps. Vous pouvez revenir à ce contact à tout moment.',
      'Si cela vous convient, remarquez une sensation légère dans une main.',
      'Observez ses contours. Où commence-t-elle à devenir moins nette ?',
      'Comme l’eau sur le sable, une sensation peut avancer, se retirer ou rester un temps au même endroit.',
      'Retrouvez des yeux votre repère dans la pièce. Laissez la main tranquille.',
      'Sentez à nouveau le poids du corps. Prenez autant de place qu’il vous faut.',
      'Pour finir, choisissez un son proche et écoutez-le quelques instants.',
    ],
    'gratitude-three': [
      'Retrouvez un tout petit plaisir de la journée. Un goût, une couleur, un son.',
      'Laissez revenir un détail de ce premier moment. Quelle lumière faisait-il ?',
      'Un deuxième souvenir se présente-t-il ? Un geste simple suffit.',
      'Cherchez un troisième instant, peut-être quelque chose de si familier que vous le remarquez à peine.',
      'Retenez celui de ces moments qui revient le plus facilement. Un seul suffit.',
      'Donnez-lui un nom de quelques mots pour le retrouver ce soir.',
    ],
    'gratitude-people': [
      'Pensez à quelqu’un dont la présence vous a fait du bien, même brièvement.',
      'Choisissez une scène précise où cette personne a fait quelque chose pour vous.',
      'Où étiez-vous ? Laissez le décor revenir autour de vous.',
      'Retrouvez un détail du geste, comme le mouvement d’une main ou le ton d’une voix.',
      'Que vous a permis ce geste, dans les minutes qui ont suivi ?',
      'Formulez un merci avec vos propres mots, aussi court que vous voulez.',
      'Gardez ces mots pour vous, ou imaginez les dire un jour à cette personne.',
      'Revenez aux sons autour de vous. Laissez le souvenir s’éloigner doucement.',
    ],
    'dream-threshold': [
      'Installez-vous pour la nuit. Sentez où les couvertures touchent votre corps.',
      'Laissez les bruits de la pièce se mêler à ceux du dehors.',
      'Derrière les paupières, remarquez une nuance de lumière ou d’ombre.',
      'Une forme peut apparaître, comme un dessin dans les nuages. Laissez-la changer.',
      'Si rien ne se dessine, restez simplement avec la couleur du fond.',
      'Suivez de loin le passage des images, comme depuis le quai d’une gare.',
      'Laissez les contours se brouiller. Vous n’avez rien à retenir.',
      'Le prochain paysage peut venir en rêve. Reposez-vous.',
    ],
    'dream-recall': [
      'Au réveil, restez dans votre position quelques instants, si elle vous convient.',
      'Quelle trace de la nuit est encore là ? Une humeur peut suffire.',
      'Si une image revient, choisissez un détail au bord de la scène.',
      'Que se passait-il juste avant ? Laissez venir ce qui veut bien revenir.',
      'Donnez un titre à ce fragment, même si ce n’est qu’une couleur.',
      'Quand vous serez prêt, vous pourrez noter ces quelques mots.',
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
