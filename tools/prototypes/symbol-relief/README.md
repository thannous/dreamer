# Relief des tableaux de symboles : banc de réglage

Essai demandé par Thanh le 19 décembre 2026 sur Noël, Danser et Feu d'artifice, à partir de
[symboles-lot-260-relief.md](../../../doc_web_interne/docs/symboles-lot-260-relief.md), puis retenu au
niveau « Cinéma » pour les fiches du site (« oui c'est parfait », « je veux le niveau cinema »), puis
étendu aux dix-sept autres symboles du lot de fin d'année sur son choix « Étendre aux 17 autres »
(19 décembre, 23 h 43 UTC). Les vingt fiches du lot ont leur relief.

## Où vit quoi

| Quoi | Où |
| --- | --- |
| Moteur servi par le site | `docs-src/static/js/symbol-relief/<empreinte>/symbol-relief.js` |
| Cartes de profondeur et fonds prolongés | `docs-src/static/js/symbol-relief/maps/` |
| Réglages par symbole | `docs-src/config/symbol-relief.json` |
| Lecture et contrôle des réglages | `scripts/lib/symbol-relief.js` (fiches et banc) |
| Branchement sur les fiches | `docs-src/static/scripts/generate-symbol-pages.js` (`SYMBOL_RELIEF_PAGES`) |
| Banc de réglage (ce dossier) | `index.html`, `build.mjs`, `depth.py` |

Une fiche reçoit le relief quand son symbole a une entrée dans `symbol-relief.json`. Ce dossier n'est
ni construit ni publié par `docs:build` : il sert à régler un tableau avant de l'ajouter.

## Sur les fiches du site

- **Niveau.** Amplitude 2 et rendu Cinéma, sans sélecteur (`SITE_LEVEL` dans `scripts/lib/symbol-relief.js`).
- **Démarrage.** Après le chargement complet de la page. L'image du héros reste celle de la page, avec sa
  priorité de chargement ; le moteur en lit une copie par une seconde requête servie par le cache.
- **Cadrage.** Le héros prend le réglage paysage ou portrait d'après le fichier que le navigateur
  affiche, et le reprend si ce fichier change (rotation, fenêtre redimensionnée).
- **Scènes.** La peinture d'une scène ouverte reçoit son relief quand elle approche de l'écran, une
  seule à la fois.
- **Moteur commun.** `js/symbol-living` reste chargé. Ses calques sont masqués tant que le relief
  tourne, et reviennent s'il s'arrête.
- **Repli.** Sans carte graphique (rendu logiciel), avec la réduction des animations, en économie de
  données ou sur un réseau 2G ou 3G, la fiche reste telle qu'avant et rien n'est téléchargé ; de même
  si un fichier manque. La résolution du rendu baisse d'abord ; un appareil qui reste trois secondes
  sous 22 images par seconde à la résolution la plus basse perd le rendu Cinéma, puis le relief s'il
  ne remonte pas. À l'impression, le canevas s'efface devant l'image de la page.
- **Essais.** `window.SymbolReliefOptions = { software: true, unguarded: true }` avant le chargement
  force le relief sur un rendu logiciel et coupe le garde de cadence ; `window.SymbolRelief.page`
  donne les instances du héros et de la scène.
- **Après une retouche du moteur.** Son dossier porte l'empreinte de son contenu (les douze premiers
  caractères de son SHA-256) : le renommer et mettre `SYMBOL_RELIEF_DIR` à jour, la construction le
  réclame. Une carte modifiée change seule son `?v=`.

## Voir le banc

```bash
node tools/prototypes/symbol-relief/build.mjs --bundle /tmp/relief   # page, moteur, cartes, peintures
node tools/prototypes/symbol-relief/build.mjs --bundle /tmp/relief --symbols christmas,bull   # deux symboles seulement
python3 -m http.server 8765 -d /tmp/relief                            # puis http://localhost:8765
```

`build.mjs` copie le moteur et les cartes du site, télécharge les peintures et les deux textures du
CDN (version épinglée dans `site-media.json`) et écrit `data.js`. C'est aussi la copie qui sert à la
page de démonstration montrée à Thanh.

## La page (`index.html`)

- **Le tableau en ouverture.** Le héros ouvre la page avec le titre et le résumé, et laisse voir le
  début de la fiche, comme sur les fiches du site : on arrive directement sur « Que signifie-t-il ? »
  (demande de Thanh ; une première version retenait le tableau pendant deux écrans et demi avec deux
  textes intermédiaires, retirés). En quittant le tableau, la page fait avancer la caméra (`drive`).
- **La fiche.** Sous le tableau, la fiche du symbole telle que le site la publie
  (`renderAtlasArticle` dans `generate-symbol-pages.js`) : même ordre, mêmes titres, mêmes textes,
  lus par `build.mjs` dans le lot et les configurations. Signification à côté de la plaque, scènes
  courantes à choisir, questions à se poser, lecture détaillée, variations, FAQ, symboles associés.
  Les blocs d'appel vers l'application ne sont pas repris.
- **Les scènes.** La peinture de la scène choisie prend le relief elle aussi (carte de profondeur à
  512 px dans `maps/<symbole>-scene-<scène>.png`, réglages dans `symbol-relief.json`, clé `scenes`).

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
- **Rendu cinéma** (`setCine`, niveau « Cinéma »). La scène est peinte hors écran avec sa profondeur,
  puis recomposée : ce qui s'écarte du plan net devient flou (le premier plan déborde sur ce qui
  l'entoure), les lumières prennent un halo, les hautes lumières se tassent, une vignette et un grain
  léger ferment l'image. Le plan net suit le pointeur tant qu'il bouge, puis revient au plan de la
  scène (`dofFocus`) ou à celui que la page impose. Sans cette recomposition (niveaux inférieurs,
  cible hors écran refusée), le rendu est direct, comme avant.
- **Scène vivante** (`life`, par cadrage). Gerbes peintes qui s'embrasent par vagues depuis leur
  centre puis s'éteignent, gerbes nouvelles qui montent et éclatent dans le ciel libre, chacune
  éclairant la fumée, l'eau et le contour des silhouettes ; guirlande qui s'allume par vagues (tons
  chauds seulement) ; lampes qui vacillent autour de leur éclat peint ; rayons de lumière entre le
  fond et le sujet, où les poussières ressortent ; eau, reflets et voile qui ondulent. Un clic ou une
  tape lance une onde de lumière qui suit le relief, et une gerbe si le point visé est dans le ciel.
- **Sources de mouvement.** Pointeur sur ordinateur, défilement et glissé horizontal du doigt sur
  téléphone, dérive lente au repos. Une seule pilote le cadre à la fois. Aucun capteur.
- **Garde-fous.** Au réglage « À l'arrêt », l'image est seule à l'écran. Sans WebGL ou si un fichier manque,
  l'image reste seule. Rien n'est rendu hors écran, dans un onglet masqué ou avec la réduction des
  animations (prise en compte en cours de visite, et aucun fichier chargé si elle est active à
  l'arrivée ; la boucle de rendu s'arrête d'elle-même, sans dépendre de l'événement du navigateur).
  La résolution du rendu baisse seule si la cadence passe sous 44 images par seconde.
- **Paliers.** La carte est lue en 8 bits puis lissée dans les zones presque plates et envoyée en
  texture à virgule (WebGL 2). Sans ce lissage, des bandes apparaissent dans les aplats sombres.

## Réglages

`docs-src/config/symbol-relief.json` donne par symbole et par cadrage le point net (`subject` → `focus`), le fond (`far`),
la position de la lumière au repos et le rôle de chaque texture, et par symbole le scintillement
(`spark`) et les poussières (`motes`), et par cadrage le plan net au repos (`dofFocus`) et la scène
vivante (`life`, décrite en tête de `symbol-relief.js`). La page propose quatre niveaux : À l'arrêt,
Doux (0,55), Spectaculaire (1,8, sans recomposition) et Cinéma (2, avec le rendu cinéma et la scène
vivante, celui par défaut depuis la demande de Thanh du 19 décembre : « c'est bien mais sois plus
ambitieux »). Les valeurs `focus` et `far` se lisent dans la carte :
`python depth.py --sample maps/christmas-hero.png 0.84,0.45`.

Les cartes ont été calculées avec `depth.py` (Depth Anything V2 Small, licence Apache 2.0) sur les
fichiers `hero-1672` et `portrait-941` publiés. Elles pèsent 22 à 67 Ko chacune ; celles des scènes
(512 × 288, calculées sur `scene-<id>-640`) 14 à 41 Ko. Un symbole coûte environ 250 Ko de cartes.

Les fonds prolongés (`maps/<symbole>-<cadrage>-back.webp`, 26 à 70 Ko) sortent de
`python depth.py --back hero.webp maps/x-hero.png maps/x-hero-back.webp` : la peinture à demi-taille,
sans ses premiers plans près des contours francs, avec la profondeur de ce fond dans la couche alpha.
C'est un remplissage calculé (fond voisin en miroir, puis teinte fondue), pas une peinture : un fond
repeint par Codex prendra sa place dans le même fichier.

## Ajouter un symbole

Ce qu'ont demandé les dix-sept symboles ajoutés après les trois premiers. Les peintures se lisent dans
`docs-src/static/img/symbols/atlas-six-v2/<symbole>/` une fois les médias rapatriés
(`npm run docs:media -- hydrate`).

1. **Cartes des deux cadrages** : `python depth.py model.onnx hero-1672-….webp maps/<symbole>-hero.png`,
   de même pour `portrait-941`, puis `--back` pour chacun.
2. **Cartes des scènes** : `python depth.py --scene model.onnx scene-<id>-640-….webp
   maps/<symbole>-scene-<id>.png` écrit la carte et affiche ses deux plans, à reporter sous `scenes`.
3. **Réglages** dans `symbol-relief.json`, par cadrage et en regardant la peinture à côté de sa carte :
   le point net (`subject`, puis `focus` lu avec `--sample`), un point du fond (`farAt`, `far` lu de
   même et gardé au moins 0,12 sous `focus`), la lumière, `dofFocus` (`focus` moins 0,03), puis la
   scène vivante : lampes sur les sources peintes, rayons depuis la lune ou une fenêtre, eau ou voile
   qui ondule. Le rôle des deux textures se décide d'après ce qu'elles peignent : un voile ou des
   confettis devant le sujet (`front`), une brume derrière lui (`mid`, `far`), un éclat ou une vapeur
   qui tient à un objet (`attach`), un reflet sur une surface (`surface`).
4. **Contrôle** : `npm run docs:build` refuse une carte absente ou en trop ; puis la fiche construite,
   relief forcé (`window.SymbolReliefOptions = { software: true, unguarded: true }` avant le
   chargement), en paysage et en portrait, regard à gauche puis à droite, et ses trois scènes ouvertes.

## Limites connues

- Au réglage le plus fort et regard tout au bord, le fond découvert derrière une tête proche est une
  brume sans détail (spectateurs du feu d'artifice), et les mèches fines suivent le fond. Des calques
  peints lèvent cette limite : voir le
  [handoff Codex](../../../doc_web_interne/docs/symboles-relief-handoff-codex.md).
- La fluidité n'a pas été mesurée sur un vrai processeur graphique (conteneur sans carte). Le banc
  affiche la cadence mesurée sur l'appareil ; sur les fiches, le garde de cadence coupe le rendu
  Cinéma puis le relief quand l'appareil ne suit pas.
- La plaque latérale reste une image fixe. Les scènes n'ont ni fond prolongé ni scène vivante.
- Les effets de la scène vivante sont placés à la main, par cadrage (centres des gerbes, lampes,
  source des rayons, zones qui ondulent), et le rôle des deux textures se décide en regardant ce
  qu'elles peignent. Un nouveau symbole demande ce réglage, ou des repères fournis avec son pack.
- Le niveau Cinéma coûte plus cher que les autres (six passes de flou à résolution réduite et une
  recomposition). Il n'a pas été mesuré sur téléphone.
