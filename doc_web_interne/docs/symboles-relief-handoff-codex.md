# Handoff Codex : calques de relief pour Noël, Danser et Feu d'artifice

19 décembre 2026. Thanh a demandé une parallaxe avec un vrai effet de profondeur sur les tableaux
de symboles, en commençant par trois prototypes (fil « Créer la parallaxe 3D des symboles »). Il a
précisé : si des calques supplémentaires donnent plus de profondeur, Claude prépare un handoff pour
Codex. Ce document dit quels calques créer. **Rien n'est à intégrer au site ni à envoyer sur le CDN
pour l'instant, et la PR 1009 ne change pas.**

## Où en est le prototype

Le prototype est dans [`tools/prototypes/symbol-relief/`](../../tools/prototypes/symbol-relief/README.md).
Il utilise les huit rôles existants sans les modifier, plus une carte de profondeur par peinture
que Claude a calculée (`depth/`, deux par symbole : paysage et portrait). Chaque pixel du tableau
se décale selon sa distance, les textures `layer` et `accent` passent devant ou derrière ce qui
est peint, une lumière suit le pointeur.

Ce que les fichiers actuels ne permettent pas : quand un objet proche glisse, ce qu'il cachait
n'existe pas dans l'image. Le moteur étire alors les pixels du fond le long du contour. C'est
invisible aux réglages Doux et Marqué. Au réglage le plus fort, les contours fins devant un fond
clair se déforment (cheveux des spectateurs du feu d'artifice, mèches du danseur).

## Ce qu'il faut créer

Pour chacun des trois symboles et pour ses **deux cadrages** (`hero` 1672 × 941 et `portrait`
941 × 1672), deux calques superposables à la peinture au pixel près :

| Calque | Contenu | Format source |
| --- | --- | --- |
| `front` | Le premier plan détouré, extrait de la peinture retenue, sur alpha réel | PNG RVBA, dimensions natives de la peinture |
| `back` | La même peinture sans ce premier plan, avec ce qu'il cachait repeint | PNG RVB, dimensions natives de la peinture |

Et, en option pour chaque symbole, une troisième texture d'effet :

| Calque | Contenu | Format source |
| --- | --- | --- |
| `near` | Quelques éléments très proches de l'œil, flous, sur alpha réel | PNG RVBA 1672 × 941, comme `layer` et `accent` |

Soit 12 fichiers obligatoires (3 symboles × 2 cadrages × 2 calques) et 3 facultatifs.

### Contenu par tableau

| Symbole | `front` (identique en paysage et en portrait, selon ce que montre chaque cadrage) | `back` doit montrer à la place | `near` proposé |
| --- | --- | --- | --- |
| Noël (`christmas`) | Le battant de la porte à gauche, avec sa poignée et sa plaque de serrure, sur toute la hauteur. Le rideau de droite s'il passe devant le sapin. | Le mur lambrissé, le tableau accroché et le parquet prolongés derrière la porte. Les branches du sapin derrière le rideau. | Deux ou trois lumières de guirlande hors mise au point, en bas à droite |
| Danser (`dancing`) | Le couple entier : corps, cheveux, veste, robe opaque. Les voiles translucides restent dans `back` s'ils ne se détourent pas proprement. | La salle sans le couple : fenêtres, lune, colonnes et reflets du parquet prolongés. Le reflet du couple au sol reste en place. | Grains de poussière larges et flous dans les rayons de lune |
| Feu d'artifice (`fireworks`) | Le garde-corps, tous les spectateurs, le lampadaire et la bannière de droite. | Le port, l'eau, ses reflets et la ville prolongés derrière eux. | Quelques étincelles larges et floues qui retombent près de l'œil |

### Contraintes

- **Aucune retouche de la peinture.** `hero` et `portrait` gardent leurs fichiers et leurs
  empreintes. `front` est découpé dans la source retenue, pas repeint.
- **Superposition exacte.** `front` posé sur `back` doit redonner la peinture. Hors de la zone
  que `front` cachait, `back` est identique à la peinture : c'est ce qui garde le passage entre
  l'image fixe et le relief invisible.
- **Contours.** Alpha réel, bord adouci sur 2 à 4 px, sans liseré de l'ancien fond dans les
  mèches et les étoffes. Pas de rectangle parasite.
- **Zone repeinte.** Même lumière, même grain et même perspective que le reste du tableau.
  Aucun nouvel objet derrière le premier plan : le regard ne doit rien y découvrir.
- **`near`.** Peu d'éléments, flous, sur les bords du cadre. Rien sur le sujet ni dans le quart
  inférieur gauche, réservé au titre.
- Direction artistique inchangée : [symbol-atlas-guidelines.md](symbol-atlas-guidelines.md).

### Remise

- Une archive à part, à côté des deux archives du lot, par exemple
  `noctalia-lot-260-relief-sources.zip`, avec pour chaque fichier son SHA-256, l'outil et le
  prompt ou l'opération exacte, comme pour les packs.
- Noms : `<id>-<hero|portrait>-front.png`, `<id>-<hero|portrait>-back.png`, `<id>-near.png`.
- Ne pas ajouter ces rôles au manifeste canonique ni à `symbol-atlas-six-assets.json` : le contrat
  des huit rôles reste tel quel tant que Thanh n'a pas validé le rendu.
- Pas d'envoi sur R2, pas de changement dans la PR 1009.

## Ce que Claude fait à la réception

1. Contrôle : dimensions, alpha, et écart entre `front` posé sur `back` et la peinture.
2. Carte de profondeur recalculée sur `back` (`tools/prototypes/symbol-relief/depth.py`).
3. Rendu en deux passes dans le prototype (fond, puis premier plan à sa propre distance) et
   nouvelle démonstration à Thanh, avec et sans ces calques.

En attendant, le prototype utilise un fond calculé (`depth.py --back` : fond voisin repris en miroir,
puis teinte fondue). Il supprime l'étirement mais laisse une brume sans détail derrière les têtes
proches au réglage le plus fort. Ton `back` peint prend sa place dans le même emplacement du moteur.

## Et pour les 17 autres symboles

Ne rien produire avant le retour de Thanh sur les trois prototypes. S'il généralise, chaque
symbole aura besoin de ses deux cartes de profondeur (Claude les calcule) et, seulement là où un
objet proche encadre la scène, de la paire `front` et `back`. Les premiers plans sont déjà nommés
dans le tableau « Repères par tableau » de [symboles-lot-260-relief.md](symboles-lot-260-relief.md).
