# Prototype : relief des tableaux de symboles

Essai demandé par Thanh le 19 décembre 2026 sur Noël, Danser et Feu d'artifice, à partir de
[symboles-lot-260-relief.md](../../../doc_web_interne/docs/symboles-lot-260-relief.md). Rien ici n'est
branché au site : ce dossier n'est ni construit ni publié par `docs:build`.

## Voir le prototype

```bash
node tools/prototypes/symbol-relief/build.mjs      # régénère data.js depuis les configurations
python3 -m http.server 8765 -d tools/prototypes/symbol-relief   # puis http://localhost:8765
```

Les peintures et les deux textures viennent du CDN (version épinglée dans `site-media.json`). Les
cartes de profondeur et les fonds prolongés sont dans `depth/`. `build.mjs --bundle <dossier>` produit une copie autonome
(peintures téléchargées), celle qui sert à la page de démonstration montrée à Thanh.

## Ce que fait le moteur (`symbol-relief.js`)

Un canevas WebGL posé sur l'image du héros. Le tableau reste une seule image : c'est une carte de
profondeur en niveaux de gris (blanc = proche) qui dit de combien chaque pixel se décale.

- **Plans.** Lancer de rayon court dans la carte (20 pas, 14 sur écran tactile). Le plan `focus`
  (le sujet) ne bouge pas, ce qui est devant et ce qui est derrière glissent en sens opposés.
  Le décalage retombe à zéro sur les bords : aucune bordure vide, aucun zoom de compensation.
- **Avancée.** En plus du décalage latéral, la caméra avance vers le sujet (`pivot`) : à l'arrivée
  sur la page avec un court balayage, au défilement, et par une respiration lente au repos. Ce qui
  est proche grandit plus vite que le fond.
- **Silhouettes.** Quand un objet proche glisse, il découvre un fond que la peinture ne contient pas.
  Le moteur reconnaît ces flancs à la pente du relief le long du regard et y pose un fond prolongé
  (`back`, calculé une fois par `depth.py --back`), qui reste fixe sous l'objet. Sans ce fichier, il
  reprend le fond voisin en miroir, adouci.
- **Textures.** `layer` et `accent` gardent les cycles du moteur actuel (`drift`, `flow`, `pulse`)
  mais vivent dans la scène : sur un plan à leur distance (`z`), masquées par ce qui est peint
  devant (`behind`), fixées à la surface (`attach`), ou visibles seulement dans les zones claires
  (`lit`, la neige derrière la vitre et ses croisillons).
- **Lumière.** Un halo chaud suit le pointeur, réveille les points déjà clairs et accroche les
  arêtes tournées vers lui (pente de la carte de profondeur).
- **Scintillement et poussières.** Les points et traits fins déjà clairs (guirlande, gerbes, reflets)
  s'avivent chacun à son rythme (`spark`). Des poussières lumineuses flottent sur trois plans,
  derrière le sujet, devant lui et tout près de l'œil, et passent derrière ce qui est peint plus près
  (`motes`).
- **Sources de mouvement.** Pointeur sur ordinateur, défilement et glissé horizontal du doigt sur
  téléphone, dérive lente au repos. Une seule pilote le cadre à la fois. Aucun capteur.
- **Garde-fous.** Au réglage « À l'arrêt », l'image est seule à l'écran. Sans WebGL ou si un fichier manque,
  l'image reste seule. Rien n'est rendu hors écran, dans un onglet masqué ou avec la réduction des
  animations (prise en compte en cours de visite, et aucun fichier chargé si elle est active à
  l'arrivée). La résolution du rendu baisse seule si la cadence passe sous 44 images par seconde.
- **Paliers.** La carte est lue en 8 bits puis lissée dans les zones presque plates et envoyée en
  texture à virgule (WebGL 2). Sans ce lissage, des bandes apparaissent dans les aplats sombres.

## Réglages

`relief.json` donne par symbole et par cadrage le point net (`subject` → `focus`), le fond (`far`),
la position de la lumière au repos et le rôle de chaque texture, et par symbole le scintillement
(`spark`) et les poussières (`motes`). La page propose quatre niveaux : À l'arrêt, Doux (0,55),
Marqué (1) et Spectaculaire (1,8, celui par défaut depuis la demande de Thanh du 19 décembre). Les valeurs `focus` et `far` se
lisent dans la carte : `python depth.py --sample depth/christmas-hero.png 0.84,0.45`.

Les cartes ont été calculées avec `depth.py` (Depth Anything V2 Small, licence Apache 2.0) sur les
fichiers `hero-1672` et `portrait-941` publiés. Elles pèsent 22 à 31 Ko chacune.

Les fonds prolongés (`depth/<symbole>-<cadrage>-back.webp`, 41 à 65 Ko) sortent de
`python depth.py --back hero.webp depth/x-hero.png depth/x-hero-back.webp` : la peinture à demi-taille,
sans ses premiers plans près des contours francs, avec la profondeur de ce fond dans la couche alpha.
C'est un remplissage calculé (fond voisin en miroir, puis teinte fondue), pas une peinture : un fond
repeint par Codex prendra sa place dans le même fichier.

## Limites connues

- Au réglage le plus fort et regard tout au bord, le fond découvert derrière une tête proche est une
  brume sans détail (spectateurs du feu d'artifice), et les mèches fines suivent le fond. Des calques
  peints lèvent cette limite : voir le
  [handoff Codex](../../../doc_web_interne/docs/symboles-relief-handoff-codex.md).
- La fluidité n'a pas été mesurée sur un vrai processeur graphique (conteneur sans carte). La page
  affiche la cadence mesurée sur l'appareil.
- Seul le héros est traité. La plaque latérale et les trois scènes gardent le moteur actuel.
