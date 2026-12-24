# Meditation dans le style de Dreamer · 23 peintures intégrées

Les six univers, quatorze séances, deux histoires et le minuteur utilisent les nouvelles peintures. Voir les captures web en [mode clair](apres-clair.jpg) et en [mode sombre](apres-sombre.jpg).

Les univers gardent leur format vertical complet, avec une vignette de 480 × 312 et un fond plus calme pour Respirer. Les séances, les histoires et le minuteur utilisent les 1 280 premiers pixels de chaque image et partagent le même WebP dans les deux thèmes.

## La direction

Meditation reprend la mise en page de Dreamer : une peinture ouvre l'écran, se fond dans une page calme, puis viennent un titre centré et une seule action.

![Accueil : Dreamer, Meditation aujourd'hui, Meditation proposé, en sombre puis en clair](comparaison-accueil.jpg)

![Listes : Dreamer, Meditation aujourd'hui, Meditation proposé, en sombre puis en clair](comparaison-listes.jpg)

Les écrans « proposés » sont des maquettes faites avec des images déjà présentes dans Meditation. Certains textes et le sélecteur d'univers y sont simplifiés ; ce sélecteur reste dans l'app.

## Ce qui change

Les couleurs de base, les polices et l'échelle de texte sont déjà communes. L'écart vient surtout de la mise en page et des images.

| | Dreamer | Meditation aujourd'hui | Proposé |
| --- | --- | --- | --- |
| Fond | Bleu nuit `#0A0E20` ou papier `#FBEFDA`, presque uni | Presque noir `#03040D` ou beige `#F0E4D4`, image derrière les listes | Les fonds de Dreamer, sans image derrière les listes |
| Image principale | Pleine largeur, fondue dans la page ; bords aquarelle en clair | Dans une arche à double filet doré, avec losange et sceau | Comme Dreamer, sans arche |
| Listes | Lignes séparées par un filet, vignette aux bords fondus | Une carte bordée par ligne | Comme Dreamer |
| Cartes | Réservées aux réglages et aux groupes de commandes | Presque partout | Comme Dreamer, rayon 24 |
| Portes « À découvrir » | Peinture, puis titre centré dessous | Titre posé sur l'image, dans un cadre | Comme Dreamer |
| Bouton principal | Rayon 18, texte à gauche, flèche à droite | Pilule, texte centré | Comme Dreamer |
| En-tête | Lune et « Noctalia », grand titre centré | Titre à gauche avec un trait | Comme Dreamer |
| Citation | Lora italique sous une petite étoile | Outfit | Comme Dreamer |
| Illustrations | Paysages peints : lac, lune, montagnes, aube dorée | Anneaux, tissus et décors 3D | Paysages peints |
| Mouvement | Entrée de 400 ms, peinture qui suit le défilement | Lent, au rythme du souffle | Entrées de Dreamer ; le souffle reste sur la respiration et le lecteur |
| Ton (français) | « tu » | « vous » | « tu » (fait) |

## Consignes de production d’origine

- **Format** : PNG vertical de **1024 × 1536**, le même pour toutes. Je recadre et je convertis en WebP.
- **Dépôt** : dans `outputs/meditation-images/` de ce dossier de travail (ignoré par Git), ou directement dans la conversation.
- **Référence de style** : joindre au prompt [sleep-v1.webp](../../../assets/images/dreamer/sleep-v1.webp) pour une image nocturne, [sleep-light-v1.webp](../../../assets/images/dreamer/sleep-light-v1.webp) pour une claire.
- **Zone calme, pour toutes** : les 40 % du bas, où l'image se fond sous le texte, et les 12 % du haut, sous l'heure et le logo.
- **Une seule version par image** : chaque univers a déjà son thème, et une séance garde la même peinture en clair et en sombre, comme un rêve dans Dreamer.

## Lot 1 : le test (3 images)

Ces trois peintures ont servi à régler les cadrages des écrans.

### 01. constellation

- **Sert à** : univers « Constellation » : haut de Rechercher, Respirer, Profil et Parcours, fond de l'exercice de respiration, page et vignette de l'univers
- **Variante** : sombre
- **À déposer** : `01-constellation.png`
- **Fichier final** : `apps/meditation/assets/worlds/constellation-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a wide moonlit mountain lake beneath an immense, quiet starry sky. A slender crescent moon hangs in the upper centre; a few stars are joined by very thin champagne-gold constellation lines. Low violet clouds, dark evergreen shores, a soft golden reflection on still water.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 02. dawn

- **Sert à** : univers « Aube intérieure » : haut de Rechercher, Respirer, Profil et Parcours, fond de l'exercice de respiration, page et vignette de l'univers
- **Variante** : claire
- **À déposer** : `02-dawn.png`
- **Fichier final** : `apps/meditation/assets/worlds/dawn-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: sunrise over a wide lake of mist. The small golden sun has just cleared a line of low blue-grey mountains; peach light opens through layered clouds and settles on pearl-coloured water. A few reeds and smooth stones on the near bank.
Palette: luminous morning, warm ivory light, pearl-grey and pale dusty blue clouds, soft peach and antique light gold. Keep detailed midtones and depth, not bleached. No navy or black areas.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 03. sleep-descent

- **Sert à** : séance « Descendre le souffle » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : nocturne, la même dans les deux thèmes
- **À déposer** : `03-sleep-descent.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/sleep-descent-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a gentle flight of old stone steps descends between reeds and pale night flowers to a perfectly still moonlit lake. A long, low veil of mist drifts away over the water like a slow exhale. Crescent moon above distant hills, one small lantern beside the steps.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

## Lot 2 : les quatre autres univers (4 images)

### 04. forest

- **Sert à** : univers « Forêt intérieure » : haut de Rechercher, Respirer, Profil et Parcours, fond de l'exercice de respiration, page et vignette de l'univers
- **Variante** : sombre
- **À déposer** : `04-forest.png`
- **Fichier final** : `apps/meditation/assets/worlds/forest-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a forest clearing at night around one great ancient oak. Moonbeams fall through its canopy, sparse golden fireflies float near the roots, and a narrow stream runs through moss and ferns. Deep blue-green shadows join the midnight palette.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 05. tide

- **Sert à** : univers « Marée profonde » : haut de Rechercher, Respirer, Profil et Parcours, fond de l'exercice de respiration, page et vignette de l'univers
- **Variante** : sombre
- **À déposer** : `05-tide.png`
- **Fichier final** : `apps/meditation/assets/worlds/tide-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a slow, peaceful view just beneath the surface of a calm night sea. Soft moonbeams descend through deep petrol-blue water onto rounded rocks and swaying sea grass; a few tiny silver fish pass far away. Reassuring and spacious, never an abyss.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 06. sanctuary

- **Sert à** : univers « Sanctuaire lunaire » : haut de Rechercher, Respirer, Profil et Parcours, fond de l'exercice de respiration, page et vignette de l'univers
- **Variante** : sombre
- **À déposer** : `06-sanctuary.png`
- **Fichier final** : `apps/meditation/assets/worlds/sanctuary-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a small stone refuge on a tiny wooded island in a still lake. One window glows with warm candlelight, reflected in the water; a wooden jetty leads to the door. Dark cypresses, violet mist, distant mountains, a small moon.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 07. cloud

- **Sert à** : univers « Temple des nuages » : haut de Rechercher, Respirer, Profil et Parcours, fond de l'exercice de respiration, page et vignette de l'univers
- **Variante** : claire
- **À déposer** : `07-cloud.png`
- **Fichier final** : `apps/meditation/assets/worlds/cloud-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a view above a vast sea of soft clouds in early morning. A small open temple of pale weathered stone stands on the nearest summit; two distant peaks emerge from the clouds. Wide pale blue and ivory sky with thin peach clouds.
Palette: luminous morning, warm ivory light, pearl-grey and pale dusty blue clouds, soft peach and antique light gold. Keep detailed midtones and depth, not bleached. No navy or black areas.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

## Lot 3 : les séances aux images abstraites (13 images)

Les séances dont l'image actuelle montre un tissu, un anneau, un nœud ou un décor 3D.

### 08. sleep-night-return

- **Sert à** : séance « Revenir à la nuit » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : nocturne
- **À déposer** : `08-sleep-night-return.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/sleep-night-return-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a sleeping garden listening to the night. A small owl rests on a mossy branch beside a round pond with water lilies; the moon shows between dark trees, tall grasses stir softly.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 09. stress-shoulders

- **Sert à** : séance « Reposer les épaules » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : nocturne
- **À déposer** : `09-stress-shoulders.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/stress-shoulders-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: two broad, rounded hills slope down gently and symmetrically towards a calm lake, like shoulders at rest. The last blue light of dusk lingers behind them, with a low moon in the hollow between.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 10. stress-unclench

- **Sert à** : séance « Desserrer » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : nocturne
- **À déposer** : `10-stress-unclench.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/stress-unclench-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a small wooden rowing boat drifts free beside a weathered jetty. Its mooring rope lies loose and uncoiled on the planks. Still evening water, wide soft ripples, a warm lantern at the end of the jetty.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 11. stress-day-close

- **Sert à** : séance « Fermer la journée » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : nocturne
- **À déposer** : `11-stress-day-close.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/stress-day-close-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: the last ember of sunset fades behind mountains. In front, a low garden gate stands almost closed at the end of a stone path, with a lantern just lit on its post and lavender on both sides.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 12. focus-one-thing

- **Sert à** : séance « Une seule chose » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : claire
- **À déposer** : `12-focus-one-thing.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/focus-one-thing-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: one single smooth stone rests on the mirror surface of a wide, empty lake at sunrise, carrying one small white flower. Everything else is quiet mist and light.
Palette: luminous morning, warm ivory light, pearl-grey and pale dusty blue clouds, soft peach and antique light gold. Keep detailed midtones and depth, not bleached. No navy or black areas.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 13. focus-thread

- **Sert à** : séance « Reprendre le fil » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : claire
- **À déposer** : `13-focus-thread.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/focus-thread-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: one narrow river, shining like a golden thread, winds without a break from distant blue mountains through a wide misty meadow towards the viewer.
Palette: luminous morning, warm ivory light, pearl-grey and pale dusty blue clouds, soft peach and antique light gold. Keep detailed midtones and depth, not bleached. No navy or black areas.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 14. focus-deep

- **Sert à** : séance « Descendre dans la tâche » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : claire
- **À déposer** : `14-focus-deep.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/focus-deep-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a small solitary lighthouse stands on a rocky islet in a perfectly calm morning sea, a fixed point for the eye. Pale mist erases the horizon.
Palette: luminous morning, warm ivory light, pearl-grey and pale dusty blue clouds, soft peach and antique light gold. Keep detailed midtones and depth, not bleached. No navy or black areas.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 15. anxiety-wave

- **Sert à** : séance « Laisser passer la vague » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : nocturne
- **À déposer** : `15-anxiety-wave.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/anxiety-wave-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: one gentle natural wave rises, softens and dissolves into lace-like foam on a smooth beach. Violet dusk above a quiet sea, a small moon low over the horizon.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 16. anxiety-chest

- **Sert à** : séance « Ouvrir la poitrine » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : claire
- **À déposer** : `16-anxiety-chest.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/anxiety-chest-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a high mountain pass opens onto an immense valley of air and light. Two cloud banks part like opening lungs over a distant lake; soft meadow grass bends in a breeze.
Palette: luminous morning, warm ivory light, pearl-grey and pale dusty blue clouds, soft peach and antique light gold. Keep detailed midtones and depth, not bleached. No navy or black areas.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 17. dream-threshold

- **Sert à** : séance « Le seuil » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : nocturne
- **À déposer** : `17-dream-threshold.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/dream-threshold-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: an old garden archway of ivy-covered stone, its wooden gate half open onto a moonlit misty valley. Pale jasmine climbs around it, a few golden motes float across the threshold.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 18. dream-lucid

- **Sert à** : séance « Reconnaître le rêve » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : nocturne
- **À déposer** : `18-dream-lucid.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/dream-lucid-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a still lake at night with one unusual detail: a thin crescent moon hangs in the sky, while its reflection in the water is a complete full moon. Everything else is calm and natural: dark pines, distant hills, low mist.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 19. gratitude-three

- **Sert à** : séance « Trois choses » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : claire
- **À déposer** : `19-gratitude-three.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/gratitude-three-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: three simple pleasures on a wooden windowsill at sunrise: a steaming ceramic cup, a ripe pear and a sprig of wild flowers in a small vase. Beyond the open window, a softly lit lake.
Palette: luminous morning, warm ivory light, pearl-grey and pale dusty blue clouds, soft peach and antique light gold. Keep detailed midtones and depth, not bleached. No navy or black areas.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 20. gratitude-year

- **Sert à** : séance « Une année en arrière » : grande image de l'accueil, fiche de la séance, lecteur, vignettes des listes
- **Variante** : claire
- **À déposer** : `20-gratitude-year.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/sessions/gratitude-year-v2.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a large old tree beside a lake, its crown passing gently through one year from left to right: pale blossom, full green, amber leaves, bare branches with light frost.
Palette: luminous morning, warm ivory light, pearl-grey and pale dusty blue clouds, soft peach and antique light gold. Keep detailed midtones and depth, not bleached. No navy or black areas.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

## Lot 4 : histoires et méditation libre (3 images)

Elles servent aussi de portes « À découvrir » sur l’accueil.

### 21. story-forest

- **Sert à** : histoire « Le courrier des arbres » : couverture, lecteur et porte « Histoires du soir » de l’accueil
- **Variante** : nocturne
- **À déposer** : `21-story-forest.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/stories/forest-v1.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: at the edge of a wood, a tiny wooden letterbox is fixed low on a beech trunk, at squirrel height. Folded beech leaves peek out of it like letters. A small lantern stands on the path, warm light on moss and bark.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 22. story-tide

- **Sert à** : histoire « La barque de papier » : couverture et lecteur
- **Variante** : nocturne
- **À déposer** : `22-story-tide.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/stories/tide-v1.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: a small folded paper boat, its sail marked with one golden dot, floats on glass-smooth water beside the last stone step of a mauve twilight harbour. A few distant warm lights, a tiny island far away.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

### 23. free-timer

- **Sert à** : « Méditation libre » : porte de l’accueil et minuteur en cours
- **Variante** : nocturne
- **À déposer** : `23-free-timer.png`
- **Fichier final** : `apps/meditation/assets/session-artwork/stories/free-v1.webp`

```text
Use case: stylized-concept. Asset type: production illustration for Noctalia Meditation, the sister app of the Noctalia dream journal. Create ONE finished vertical illustration, 1024 by 1536 pixels. Style: richly painted cinematic dreamscape, atmospheric digital oil painting with fine visible brushwork, natural detail, soft depth and matte textures. It must look like a real, quiet place, not an abstract or 3D-rendered object.
Scene: an antique brass hourglass stands on a flat mossy stone beside a moonlit lake, its fine champagne sand almost still. Reeds and soft violet mist around it. The hourglass is large and unmistakable.
Palette: restrained ink midnight blue, muted violet and antique champagne gold. Soft moonlight, a few small warm lights, no bright white hotspots.
Composition: the main subject sits in the upper 55% of the image and within the central 65% of its width, recognizable at thumbnail size. The top 12% is calm and low in detail. The lower 40% fades into quiet, low-detail water, mist or ground, reserved for text added by the app. Edge-to-edge artwork.
Artwork only: no UI, text, letters, logo, watermark, border or collage. No people or faces. No glowing rings, portals, abstract fabric, glass or chrome shapes. Avoid neon and saturated candy colours.
```

## Ce que je ne redemande pas

- **Objectifs du premier lancement** (6), **niveaux** (3), **lune de durée** et **horloge de rappel** : déjà dans le ton nuit et or de Dreamer.
- **Vignettes d'univers, catégories et programmes** : je les tire des images ci-dessus et des séances.
- **Dix séances aux paysages déjà proches** : `sleep-quick-fall`, `sleep-body-scan`, `stress-storm`, `focus-morning`, `anxiety-ground`, `anxiety-evening`, `gratitude-ordinary`, `gratitude-people`, `dream-recall`, `dream-question`. Elles ne font que 960 × 540, donc elles seront un peu douces en grand. On pourra les refaire plus tard si cela se voit.
