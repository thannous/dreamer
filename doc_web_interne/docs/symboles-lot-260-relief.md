# Le relief des rêves de fin d’année

## Pour Claude

Sur Noël, le regard franchit le seuil du salon. La neige glisse lentement derrière la vitre. Une guirlande s’allume plus près, dans les branches du sapin. Le mouvement doit donner envie de regarder plus longtemps la scène, sans déplacer le sapin ni faire onduler le fauteuil.

## Matière disponible

Le [manifeste des peintures](../../data/symbol-lots/lot-260/artwork.json) fournit les empreintes des deux archives, les trois identifiants de scène et les réglages `motion` de chaque symbole. Le [brief illustrateur](symboles-lot-260-handoff-codex.md) fixe le contenu des scènes. Les six versions linguistiques partagent les mêmes fichiers.

Chaque symbole possède un paysage, un portrait recomposé, une plaque détourée pour la marge et trois scènes. Les objets proches, le sujet et le décor sont peints ensemble. Les deux seules textures d’effet indépendantes, `layer` et `accent`, ont un vrai canal alpha. La plaque représente une scène entière et sa perspective lui est propre. La superposer au paysage ferait apparaître deux fois le sujet.

Les réglages du lot utilisent le moteur partagé. Chaque cadrage a ses propres points d’ancrage, échelles et durées. Dans `place.at`, les coordonnées sont des fractions de la largeur et de la hauteur **de la peinture** depuis son coin supérieur gauche. Le moteur applique le recadrage avec `atlasSixBox` et la taille réelle de l’image. Pour la première vignette, utiliser `motion.thumb` quand aucune surcharge n’est définie dans `motion.scenes`. Le petit tracé lumineux possède un cadrage distinct pour le portrait et le paysage.

## Essai de parallaxe à réaliser

1. Commencer par Noël, Danser et Feu d’artifice pour comparer une fenêtre, une étoffe en mouvement et un reflet. Conserver une référence à l’arrêt au premier affichage.
2. Sur ordinateur, incliner très légèrement l’ensemble du tableau autour de son centre au déplacement du pointeur. Essayer au maximum 1,5° sur chaque axe, une perspective de 1 200 px et un retour progressif au repos en 300 ms. Garder titre, commandes et zone de clic fixes.
3. Faire réagir les deux textures selon leur profondeur. Tester un écart de 6 à 12 px au premier plan sur un écran large et 2 à 4 px au fond. Les lueurs attachées aux flammes, à la lune ou au verre suivent le tableau sans décalage. Tenir compte du déplacement de défilement existant. Une seule source de mouvement pilote le cadre à un instant donné.
4. Sur téléphone, privilégier le défilement vertical, sans permission de capteur. Vérifier le cadrage du portrait aux deux extrêmes. Suspendre les effets hors écran, dans un onglet masqué et lors de la lecture. Respecter immédiatement la réduction des animations, y compris si elle est activée en cours de visite.
5. Contrôler les trois scènes ouvertes et fermées, le clavier et les six langues. Vérifier que la marge reste masquée sur téléphone, qu’aucune bordure vide n’apparaît et que le mouvement ne déclenche aucun nouveau téléchargement.

Pour un décalage indépendant des objets peints avec occultation réelle, il faudra préparer des masques et les fonds cachés derrière les objets. Ce lot ne contient pas de cartes de profondeur. Éviter de déformer les visages, les lignes de fuite et les contours au moyen d’un déplacement uniforme de pixels.

## Repères par tableau

| Tableau | Intention de profondeur | Calque proche ou mobile | Ancrage à préserver |
| --- | --- | --- | --- |
| Noël (`christmas`) | Le regard franchit la porte. La neige tombe derrière la fenêtre et les lumières restent sur les branches du sapin. | Neige lointaine | Guirlande du sapin |
| Fête (`party`) | La silhouette reste au seuil. Quelques confettis passent devant elle tandis que les lanternes éclairent la salle en profondeur. | Confettis proches | Lanternes en hauteur |
| Repas de famille (`family`) | Le dossier de la chaise vide se détache de la table. La vapeur des plats monte devant les bougies. | Vapeur des plats | Flammes des bougies |
| Feu d'artifice (`fireworks`) | Le garde-corps et les spectateurs encadrent le port. Les retombées d’étincelles et les reflets dansent à deux hauteurs différentes. | Traînées d’étincelles | Axe du reflet sur l’eau |
| Gâteau (`cake`) | Le couteau mène le regard vers la part manquante. Les grains de sucre passent devant le gâteau, la flamme reste sur la mèche. | Sucre en suspension | Mèche de la bougie |
| Alcool (`alcohol`) | Le bord du comptoir reste bien net. La brume trouble les tabourets du fond, les reflets restent sur les verres. | Brume du bar | Bord des verres |
| Voyage (`travel`) | Les herbes proches défilent devant le voyageur. Les nuages glissent au-dessus du train et de la ville lointaine. | Nuages de la vallée | Lumières lointaines |
| Danser (`dancing`) | Le ruban lumineux longe la robe et passe devant les danseurs. La poussière reste dans les rais de lune. | Ourlet éclairé | Poussière dans les rayons |
| Gagner au loto (`lottery`) | Une boule floue entre dans le cadre. Le billet reste net entre la main, la poussière dorée et les lampadaires lointains. | Boules au premier plan | Billet vierge au centre de la main |
| Bijoux (`jewelry`) | Les perles au premier plan guident le regard vers le coffret. Un éclair parcourt la chaîne, une lueur effleure le miroir. | Reflet du miroir | Chaîne du coffret |
| Uriner (`urinating`) | Le chambranle proche accentue la fuite du couloir. Les reflets restent au sol et la brume se perd entre les portes. | Brume au fond du couloir | Ondes au sol |
| Œufs (`eggs`) | Des fétus de paille passent au bord du nid. La fissure s’éclaire doucement devant les arbres lointains. | Fétus dans l’air | Fissure lumineuse |
| Viande (`meat`) | Le marbre avance vers le regard. La lumière se balance au-dessus du papier et une brume froide rase le comptoir. | Vapeur froide | Axe de la lampe |
| Insectes (`insects`) | Les papillons proches traversent la lumière. La lanterne reste le point fixe devant le jardin plus sombre. | Petits papillons | Lanterne |
| Robe de mariée (`wedding-dress`) | La traîne mène à la robe immobile. Le tulle se soulève légèrement devant la poussière éclairée par la fenêtre. | Bord du voile | Poussière du grenier |
| Fruits (`fruit`) | Le feuillage proche glisse devant les fruits. Les reflets suivent les gouttes de rosée, le verger garde sa profondeur. | Feuillage | Rosée sur les fruits |
| Faire le ménage (`cleaning`) | Le seau au premier plan cadre le sol brillant. Les reflets suivent la surface humide et la poussière monte devant la fenêtre. | Poussière soulevée | Reflet du parquet |
| Fumer (`smoking`) | Le rebord et la main restent nets. La fumée se déroule devant les toits et la braise reste attachée au bout de la cigarette. | Fumée | Braise |
| Règles (`period`) | Les pétales secs se soulèvent près du tissu. Le ressac argenté reste au loin sous la lune. | Pétales au premier plan | Écume au loin |
| Taureau (`bull`) | Les herbes passent devant l’animal. Son souffle se dissipe près du mufle et la brume rase la prairie derrière lui. | Souffle | Brume au ras du sol |
