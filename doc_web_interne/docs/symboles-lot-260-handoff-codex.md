# Handoff Codex : images du lot 240 → 260 (fin d'année 2026)

19 décembre 2026. Thanh a demandé 20 symboles de plus pour la fin d'année, 3 articles et 1 guide
(fil « Ajouter 20 symboles, 3 articles et 1 guide de fin d'année »). Il a choisi que **Codex crée les
packs d'images**, comme pour les 240 premiers, et a précisé que **le guide a aussi besoin de son
illustration**. Claude écrit les textes ; ce document dit quelles images créer.

Source de ce document : [`data/symbol-lots/lot-260/images.json`](../../data/symbol-lots/lot-260/images.json)
(mêmes identifiants, mêmes prompts, lisible par script).

## Ce qu'il faut créer

| Quoi | Nombre | Détail |
| --- | --- | --- |
| Packs de symboles | 20 | Huit rôles chacun : `hero`, `portrait`, `plate`, trois `scene-<id>`, `layer`, `accent` |
| Fichiers sources | 160 | 20 × 8, PNG natifs, prompts et SHA gardés dans l'archive du lot |
| Illustration de guide | 1 | Un master PNG, décliné en 16:9 et 4:5 par le build |
| Couvertures d'articles | 0 | Les trois articles reprennent des peintures de symboles déjà en ligne |

Dimensions natives attendues, identiques aux packs existants (voir `stage` dans
`docs-src/config/symbol-atlas-six-assets.json`) : hero et scènes 1672 × 941, portrait 941 × 1672,
plaque 1254 × 1254 sur alpha réel, `layer` et `accent` 1672 × 941 transparents.

## Direction artistique

Référence unique : [symbol-atlas-guidelines.md](symbol-atlas-guidelines.md) et la section « Direction
artistique et mouvement » de [suivi-symboles/HANDOFF.md](suivi-symboles/HANDOFF.md). Rien ne change
pour ce lot. Rappel à coller avant chaque prompt :

```text
Detailed dreamlike digital painting for the Noctalia dream dictionary. Near-black ink #0A0514,
deep indigo and violet, ivory light, champagne-gold accents kept local. Crisp subject, localised
mist, calm and slightly uncanny. No text, letters, numbers, logos, watermark, frame or painted
interface. No recognisable real person, no face in close-up, no gore, nothing explicit.
Hero 16:9: subject on the right, lower left dark for the title. Portrait 9:16: whole subject in
the upper two thirds, dark bottom for the title. Plate: self-contained scene with irregular
painted edges fading to real alpha.
```

Le portrait et la plaque reprennent le sujet du hero, recomposés pour leur format. Les deux effets
proposés par symbole sont des suggestions pour `layer` et `accent` : garde deux phénomènes
visiblement différents, comme le demande le guide.

### Sujets à traiter avec retenue

- **Uriner** et **Règles** : jamais de corps montré ni de liquide réaliste. Les prompts passent par
  l'eau claire, le couloir de portes, les pétales rouges, la lune et la marée.
- **Viande** : nature morte, pas de sang qui coule, pas d'animal abattu.
- **Alcool** et **Fumer** : pas d'image flatteuse ou publicitaire, pas de marque, pas d'étiquette lisible.
- **Insectes** : inquiétant mais pas répugnant, vus à distance.
- **Noël**, **Repas de famille**, **Danser** : le proche décédé est une silhouette de lumière vue de dos,
  paisible, jamais un cadavre ni un fantôme effrayant.
- **Gagner au loto** : aucun chiffre lisible, aucun logo de loterie.

## Les 20 packs

Les identifiants de scène sont définitifs : ce sont ceux des variantes du texte (titre anglais de la
variante, en minuscules avec des tirets). Les titres des variantes dans les six langues sont dans
`data/symbol-lots/lot-260/` et arrivent avec la PR des textes.

### 1. Noël (`christmas`, actions)

- **Hero** : A quiet living room at night seen from the doorway: a tall fir tree on the right hung with small ivory lights and a few champagne-gold baubles, wrapped parcels at its foot, one armchair left empty, snow falling behind a tall window, the left and lower part of the room sinking into deep indigo shadow.
- **Effets suggérés** : slow snowfall drifting behind the window (`layer`) ; soft twinkle of the tree lights (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `a-decorated-christmas-tree` | Un sapin de Noël décoré | Close view of a fir tree being decorated at night: one hand, seen from behind the shoulder, hanging a last glass bauble; ivory fairy lights, an open box of ornaments on the floor, violet shadows. |
| `christmas-with-a-loved-one-who-has-died` | Noël avec un proche disparu | A laid Christmas table at night with candles; at the far end an elderly figure seen from behind, slightly translucent and haloed in ivory light, sits among the family silhouettes as if nothing had changed. |
| `christmas-out-of-season` | Noël hors saison | A decorated Christmas tree standing alone in a summer meadow at dusk, tall grass and wildflowers around it, fireflies instead of snow, its ivory lights glowing against a warm violet sky. |

### 2. Fête (`party`, actions)

- **Hero** : A large room at night strung with paper lanterns and garlands, indistinct silhouettes dancing and talking on the right under ivory light, confetti suspended in the air, and in the dark lower left a single figure seen from behind at the edge of the room, watching.
- **Effets suggérés** : confetti drifting down slowly (`layer`) ; lanterns pulsing softly (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `a-party-full-of-strangers` | Une fête pleine d'inconnus | A crowded party seen from just inside the door: every guest is a faceless violet silhouette holding a glass, ivory lanterns overhead, one figure from behind hesitating on the threshold. |
| `a-birthday-party` | Une fête d'anniversaire | A birthday table at night: a cake with lit candles in the centre, paper garlands, balloons drifting to the ceiling, chairs pulled back as if the guests had just stood up, ivory candle glow on indigo. |
| `nobody-comes-to-your-party` | Personne ne vient à votre fête | A carefully decorated room with rows of empty chairs, untouched glasses and plates, garlands and balloons; one figure seen from behind sitting alone at the long table, a clock on the wall, moonlight through the window. |

### 3. Repas de famille (`family`, people)

- **Hero** : A long family table at night seen slightly from above, on the right: candles, dishes passing from hand to hand, silhouettes of several generations leaning toward each other, one chair left empty; the left and bottom of the image fall into indigo darkness.
- **Effets suggérés** : candle flames flickering (`layer`) ; warm steam rising from the dishes (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `a-family-meal-around-one-table` | Un repas de famille autour d'une table | Hands of different ages reaching across a crowded dinner table to pass a large dish, candles, bread, glasses, faces left in shadow, ivory light on the tablecloth. |
| `a-relative-who-has-died-sits-at-the-table` | Un proche décédé assis à table | The same family table; one seat is occupied by a calm, slightly luminous and translucent figure seen from behind, while the others keep eating without surprise; soft ivory halo, deep violet room. |
| `an-argument-during-the-family-meal` | Une dispute pendant le repas | A family table mid-quarrel: two silhouettes standing and leaning toward each other across the table, a knocked-over glass spilling, the others frozen, candles guttering, a child's figure looking down at the plate. |

### 4. Feu d'artifice (`fireworks`, objects)

- **Hero** : Fireworks bursting in ivory and champagne gold over a dark harbour at night, on the right of the frame, their reflections trembling on the water; a small crowd of silhouettes on the quay seen from behind; the lower left stays in deep ink.
- **Effets suggérés** : sparks falling slowly from each burst (`layer`) ; reflections shimmering on the water (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `fireworks-in-the-night-sky` | Un feu d'artifice dans le ciel | A single huge chrysanthemum firework opening above rooftops, a couple of small figures on a balcony seen from behind looking up, violet sky, ivory and gold sparks. |
| `fireworks-going-off-inside-the-house` | Un feu d'artifice dans la maison | A living room at night where small fireworks burst under the ceiling, sparks raining on the sofa and the table lamp, curtains lit from inside, the scene strange rather than dangerous. |
| `fireworks-falling-on-you` | Un feu d'artifice qui vous retombe dessus | A figure seen from behind on an empty square raising an arm as a shower of glowing sparks falls straight toward them, long shadows on the cobbles, the burst far too close overhead. |

### 5. Gâteau (`cake`, objects)

- **Hero** : A tall layered cake on a stand, on the right of a dark kitchen table at night, lit by one candle, a single slice already cut and missing, crumbs and a silver knife beside it, soft violet shadows filling the left and bottom.
- **Effets suggérés** : candle flame flickering (`layer`) ; fine sugar dust drifting in the light (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `a-birthday-cake` | Un gâteau d'anniversaire | A birthday cake crowded with lit candles carried toward the viewer by two hands, faces out of frame, the candlelight the only light in an indigo room. |
| `baking-a-cake` | Préparer un gâteau | A night kitchen worktop: a mixing bowl, flour in the air, eggs and a whisk, an oven glowing ivory behind, hands seen from above folding the batter. |
| `a-cake-you-cannot-eat` | Un gâteau qu'on ne peut pas manger | A magnificent cake under a glass dome on a pedestal in an empty pastry shop at night, a hand resting on the glass from outside, moonlight, the cake glowing and out of reach. |

### 6. Alcool (`alcohol`, objects)

- **Hero** : A bar counter at night on the right: a few glasses and a half-empty bottle catching ivory light, the room behind it tilting and doubling slightly as if seen through a haze, stools empty, deep ink on the left and below.
- **Effets suggérés** : a slow haze swaying across the room (`layer`) ; glints sliding along the glasses (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `being-drunk` | Être ivre | A night street seen at a tilt: lamp posts bending, the pavement rippling like water, a figure seen from behind steadying a hand on a wall, doubled ivory lights. |
| `drinking-again-after-quitting` | Reboire après avoir arrêté | A single full glass on a kitchen table in moonlight, a hand stopped a few centimetres from it, a calendar and a set of keys nearby, everything else in violet shadow. |
| `a-drunk-relative` | Un proche ivre | A doorway at night: a tall familiar silhouette swaying on the threshold against the light of the hall, seen from a child's eye level inside the dark room, a coat sliding off one shoulder. |

### 7. Voyage (`travel`, actions)

- **Hero** : A winding road at night leading from the dark lower left toward a distant lit city on the right horizon, a small figure with a bag seen from behind at the first bend, a train crossing a viaduct far away, paper map lines faintly drawn in the sky.
- **Effets suggérés** : thin clouds sliding across the sky (`layer`) ; distant lights twinkling on the horizon (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `travelling-to-another-country` | Voyager dans un autre pays | A figure seen from behind stepping out of a station into an unknown city at night: unfamiliar rooftops and domes, lanterns, signs reduced to abstract shapes with no readable text. |
| `travelling-by-train` | Voyager en train | Inside a night train compartment: an empty seat by the window, a coat and a small bag, a moonlit landscape streaming past outside, ivory reading lamp. |
| `travelling-with-your-family` | Voyager en famille | A family of silhouettes of different heights seen from behind, walking along a platform with suitcases toward a waiting train, one child looking back over the shoulder. |

### 8. Danser (`dancing`, actions)

- **Hero** : A couple of dancers in silhouette on the right, mid-turn on a moonlit ballroom floor, the fabric of a dress trailing light like a brushstroke, tall windows behind them, the rest of the hall empty and dark.
- **Effets suggérés** : a trail of light following the movement (`layer`) ; dust motes turning in the moonbeams (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `dancing-with-someone` | Danser avec quelqu'un | Two figures dancing close, seen from behind and above, hands joined, their shadows merging on a wooden floor, a single ivory lamp. |
| `dancing-alone` | Danser seul | One figure dancing alone with arms open in an empty room at night, a record player glowing in the corner, moonlight through the window drawing a square on the floor. |
| `dancing-with-someone-who-has-died` | Danser avec un proche décédé | A slow dance in a dim living room: one solid figure seen from behind and one partner made of soft ivory light, slightly translucent, an old armchair and framed photographs in the shadows. |

### 9. Gagner au loto (`lottery`, actions)

- **Hero** : A hand, on the right, holding a small paper ticket up to the light of a street lamp at night, numbered balls floating in the air around it like small moons, gold dust falling, the street behind empty and violet.
- **Effets suggérés** : gold dust falling slowly (`layer`) ; the floating balls bobbing gently (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `winning-the-jackpot` | Gagner le gros lot | A shower of gold coins and paper streamers falling into a dark kitchen where a figure seen from behind stands still, one hand over the mouth, a ticket on the table. No readable numbers. |
| `dreaming-of-the-winning-numbers` | Rêver des numéros gagnants | Glowing spheres lined up in the night sky above a bed like a constellation, each marked with an abstract unreadable sign, a sleeper's outline below, a notebook on the bedside table. |
| `someone-else-wins` | Quelqu'un d'autre gagne | Through a lit window at night, a group of silhouettes celebrating with raised arms and falling confetti; outside in the dark street, one figure seen from behind watching, hands in pockets. |

### 10. Bijoux (`jewelry`, objects)

- **Hero** : An open jewellery box on a dressing table at night, on the right: a gold necklace spilling over its edge, a ring, pearl earrings, each catching one ivory light, an oval mirror behind reflecting only the moon.
- **Effets suggérés** : small glints travelling along the gold (`layer`) ; a soft shimmer in the mirror (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `gold-jewellery` | Des bijoux en or | Two cupped hands holding a tangle of gold chains, bracelets and rings that glow champagne-gold against deep violet, light passing between the fingers. |
| `losing-a-piece-of-jewellery` | Perdre un bijou | A single earring lying in the grass of a dark garden, catching the moon; further away a figure seen from behind searching the ground with a lantern in the wrong place. |
| `finding-jewellery` | Trouver des bijoux | A hand brushing sand away from a half-buried necklace on a moonlit beach, pearls and gold emerging, small waves behind. |

### 11. Uriner (`urinating`, body)

- **Hero** : A long corridor of identical doors at night, on the right one door ajar with ivory light and the edge of a white washbasin visible, a figure seen from behind hurrying toward it in pyjamas, the floor reflecting the light like water. Discreet, nothing explicit.
- **Effets suggérés** : light rippling on the wet floor (`layer`) ; a faint mist drifting along the corridor (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `urinating-in-public` | Uriner en public | A vast station hall at night with a row of cubicles that have no doors, indistinct passers-by all around, a figure seen from behind stopped in front of them, hesitating. Nothing explicit. |
| `wetting-the-bed` | Faire pipi au lit | An empty bed in moonlight with rumpled sheets pushed back, a glass of water knocked over on the bedside table and dripping, a night light glowing, a child's slipper on the floor. |
| `being-unable-to-stop` | Ne plus pouvoir s'arrêter | A thin stream of clear water running across a tiled bathroom floor, under the door and down a dark staircase where it widens into a moonlit river. Symbolic, nothing explicit. |

### 12. Œufs (`eggs`, objects)

- **Hero** : A straw nest on the right holding three pale eggs that glow faintly from within, one of them finely cracked with ivory light leaking out, set on a dark branch at night with mist below.
- **Effets suggérés** : light pulsing inside the eggs (`layer`) ; fine straw dust and mist drifting (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `broken-eggs` | Des œufs cassés | A dropped basket on a stone kitchen floor at night, eggs broken around it, yolk shining like small moons, one egg still whole and rolling away. |
| `eggs-in-a-nest` | Des œufs dans un nid | A nest hidden in tall grass seen from above, five speckled eggs, a hand held back just above them without touching, dew and moonlight. |
| `eggs-hatching` | Des œufs qui éclosent | An egg splitting open on straw, a small beak and damp feathers appearing, warm ivory light from inside the shell, other eggs waiting in shadow. |

### 13. Viande (`meat`, objects)

- **Hero** : A butcher's marble counter at night on the right: a cut of red meat on waxed paper under one hanging lamp, a cleaver set down beside it, brass scales, the shop behind dark and empty. Painterly, no gore, no blood pooling.
- **Effets suggérés** : the hanging lamp swaying slightly (`layer`) ; cold mist drifting over the counter (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `raw-meat` | De la viande crue | A piece of raw red meat on a white plate on an otherwise empty table, moonlight from a window, a fork and knife untouched on either side. Still-life treatment, no gore. |
| `cooking-or-grilling-meat` | Cuire ou griller de la viande | A grill over glowing embers in a dark garden at night, pieces of meat browning, sparks rising, silhouettes of guests waiting further back. |
| `buying-meat` | Acheter de la viande | A night market stall with hanging lamps, a butcher's silhouette handing a wrapped parcel across the counter to a figure seen from behind, other stalls fading into violet mist. |

### 14. Insectes (`insects`, animals)

- **Hero** : A lit paper lantern on the right of a dark porch at night, surrounded by a cloud of moths, beetles and winged insects of many shapes, some settled on the wooden post, their wings catching ivory light; ink-dark garden on the left.
- **Effets suggérés** : small insects circling the lantern (`layer`) ; wing glints flickering (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `insects-crawling-on-you` | Des insectes sur le corps | A forearm and hand resting on a windowsill at night, a few beetles and ants walking along the sleeve and fingers, seen from a slight distance, uneasy but not horrific. |
| `insects-in-the-house` | Des insectes dans la maison | A tidy living room at night where lines of small insects cross the floor and climb the walls toward the ceiling lamp, a door ajar onto the garden. |
| `insects-in-your-bed` | Des insectes dans le lit | A bed with the blanket thrown back in moonlight, a scattering of small dark insects on the white sheet and pillow, a bedside lamp just switched on. |

### 15. Robe de mariée (`wedding-dress`, objects)

- **Hero** : A white wedding dress on a dressmaker's form, on the right of a dark attic room at night, its long train spreading across the floorboards, lit by a single window of moonlight, a veil lifting slightly in a draught.
- **Effets suggérés** : the veil stirring in a slow draught (`layer`) ; dust motes glowing in the moonbeam (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `wearing-a-wedding-dress` | Porter une robe de mariée | A figure in a wedding dress seen from behind in front of a tall mirror at night; the reflection shows the dress but leaves the face in shadow, candles on either side. |
| `a-stained-or-torn-wedding-dress` | Une robe de mariée tachée ou déchirée | The hem of a white wedding dress dragging through mud and wet leaves on a night path, a tear in the lace, a hand gathering the fabric. |
| `choosing-a-wedding-dress` | Choisir une robe de mariée | A long rail of white dresses in an empty bridal shop at night, one dress pulled half out by a hand, mirrors multiplying the rows, ivory lamp. |

### 16. Fruits (`fruit`, nature)

- **Hero** : A branch heavy with ripe fruit on the right, pomegranates, figs and pears glowing softly against a night orchard, one fruit split open showing its seeds, mist between the trunks and deep ink on the lower left.
- **Effets suggérés** : leaves stirring in a light wind (`layer`) ; dew glints on the fruit (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `ripe-fruit` | Des fruits mûrs | A wide bowl overflowing with ripe fruit on a table by a moonlit window: grapes, peaches, figs, one cut orange, each with a soft ivory highlight. |
| `rotten-fruit` | Des fruits pourris | The same kind of bowl, forgotten: fruit collapsed and darkened, one still-perfect apple on top, a few fallen petals, cold violet light. Melancholy, not disgusting. |
| `picking-fruit-from-the-tree` | Cueillir des fruits sur l'arbre | A hand reaching up on tiptoe into the leaves of a night orchard toward a glowing fruit just out of reach, a ladder and a basket below. |

### 17. Faire le ménage (`cleaning`, actions)

- **Hero** : A figure seen from behind on the right, mopping the floor of a large dark room at night; behind the mop the floor shines like still water and reflects the moon in the window, ahead of it the boards are dull and dusty; a bucket, an open door.
- **Effets suggérés** : reflections moving on the wet floor (`layer`) ; dust rising in the light (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `cleaning-the-house` | Nettoyer la maison | A broom, bucket and cloths in the middle of a half-cleaned room at night: one half gleaming and ordered, the other still cluttered and grey, an open window. |
| `cleaning-someone-elses-home` | Faire le ménage chez quelqu'un d'autre | A figure seen from behind dusting framed photographs of strangers in an unfamiliar, ornate living room at night, a coat that is not theirs on a chair. |
| `dirt-that-keeps-coming-back` | Une saleté qui revient toujours | A hand wiping a dark stain on a wall that spreads again just behind the cloth, like ink in water, bucket overflowing, moonlight. |

### 18. Fumer (`smoking`, actions)

- **Hero** : A hand holding a lit cigarette at an open window at night, on the right; the smoke rises and unfolds into slow shapes, a bird, a staircase, a face without features, against a violet sky; an ashtray on the sill.
- **Effets suggérés** : smoke curling upward slowly (`layer`) ; the ember glowing and dimming (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `smoking-after-you-have-quit` | Fumer alors qu'on a arrêté | A figure seen from behind on a balcony at night looking at the lit cigarette in their own hand with surprise, an unopened pack of gum on the railing, the city below. |
| `smoking-when-you-have-never-smoked` | Fumer sans avoir jamais fumé | A hand holding a cigarette awkwardly, far from the body, in a mirror-lined corridor at night, the reflections each holding it a different way. |
| `smoking-a-cigar` | Fumer un cigare | A deep leather armchair seen from behind in a dark study, a thick column of cigar smoke rising above its back into the light of a green-shaded lamp. |

### 19. Règles (`period`, body)

- **Hero** : A full moon on the right above a dark sea, and on a windowsill in the foreground a white cloth with a handful of deep red poppy petals scattered across it, the tide line glowing below. Symbolic and discreet, no body shown, no blood depicted.
- **Effets suggérés** : the tide moving slowly (`layer`) ; petals lifting in a light draught (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `a-period-that-starts-unexpectedly` | Des règles qui arrivent par surprise | A figure in a pale dress seen from behind stopping suddenly in a night street, one hand reaching toward a bag, a single red petal on the pavement behind her. Discreet, nothing explicit. |
| `a-stain-on-your-clothes` | Une tache sur les vêtements | A white dress hung on a chair in moonlight with one small red mark shaped like a petal near the hem, a basin of water and a cloth beside it. |
| `a-period-after-the-menopause` | Des règles après la ménopause | An older woman's hands holding a red flower in bloom in winter, snow on the windowsill behind, an hourglass on the table, ivory light. |

### 20. Taureau (`bull`, animals)

- **Hero** : A massive dark bull standing on the right in a moonlit field at night, head lowered, breath steaming, horns catching ivory light, mist around its legs; powerful and still rather than aggressive; ink-dark grass on the lower left.
- **Effets suggérés** : breath steaming in the cold air (`layer`) ; mist sliding across the field (`accent`).

| Scène (`scene-<id>`) | Variante | Prompt |
| --- | --- | --- |
| `a-bull-chasing-you` | Un taureau qui vous court après | A narrow country lane at night seen from behind a running figure, a bull's dark mass and lit horns closing in behind, dust raised, a gate far ahead. |
| `a-black-bull` | Un taureau noir | A pure black bull seen in profile against a huge pale moon on a hill crest, almost a cut-out, only the eye and the edge of the horns lit. |
| `bulls-loose-in-the-street` | Des taureaux lâchés dans la rue | Several bulls running down a narrow old town street at night between closed shutters, lanterns swinging, a figure pressed into a doorway seen from behind. |

## L'illustration du guide

Guide « Rêves de fin d'année » (`guide.holiday-winter-dream-symbols`), dans les six langues. Même format que les autres guides :
un master `docs-src/static/img/seo/sitewide-2026-07-v1/masters/holiday-winter-dream-symbols-v1.png`, puis l'entrée
`"guide.holiday-winter-dream-symbols": "holiday-winter-dream-symbols-v1"` dans `docs-src/config/page-illustrations.json`. Le build en tire les
déclinaisons 16:9 (480, 800, 1200) et 4:5 (480, 800) en AVIF et WebP.

- **Prompt** : A window seen from inside a dark room on a winter night: frost on the panes, a candle and a small wrapped parcel on the sill, snow falling on the rooftops outside, a few distant fireworks low on the horizon, and behind, half in shadow, a laid table with one empty chair. Subject centred so that both a 16:9 crop and a 4:5 crop keep the window, the candle and the chair.

Tant que cette entrée n'existe pas, la page du guide s'affiche sans illustration.

## Ordre des opérations

1. Claude livre les textes dans la PR du fil (branche `claude/project-thread-eblnh8`) : 3 articles,
   le guide, et les 20 fiches en six langues rangées dans `data/symbol-lots/lot-260/`. Elles ne sont
   pas encore branchées au catalogue : sans leurs images, `docs:check` refuserait les 20 fiches
   (« missing dedicated image in symbol-image-assets.json »).
2. Codex crée les 20 packs et l'illustration du guide d'après ce document, archive les sources,
   puis lance l'intégration du lot avec `node scripts/integrate-symbol-lot.mjs data/symbol-lots/lot-260`
   (catalogue, textes longs, guide). Le mode d'emploi et la liste des compteurs à mettre à jour sont
   dans [data/symbol-lots/lot-260/README.md](../../data/symbol-lots/lot-260/README.md).
3. Envoi des images sur le stockage Cloudflare : il faut une clé d'accès en écriture, et
   [site-media-storage.md](site-media-storage.md) rappelle que celle d'octobre ne vaut plus
   autorisation. **Demander l'accord de Thanh avant tout envoi.**
4. `docs:media refresh`, `upload`, `verify`, puis `docs:build`, `docs:check` et la preuve habituelle.
5. Publication du site : seulement sur le feu vert de Thanh.

## Ce que ce document ne décide pas

Les placements, zooms et durées des deux effets par surface, la QA du lot et son suivi (Excel, CSV,
`symbol-rollout.json`) restent ceux de la chaîne habituelle. Aucun prompt ne vaut validation visuelle
de Thanh.
