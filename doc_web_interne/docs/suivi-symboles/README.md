# Suivi des 260 symboles dans les six langues

[Tableau Excel](suivi-260-symboles-6-langues.xlsx) · [CSV](symbol-rollout.csv) · [État vérifiable](snapshot.json) · [Passation](HANDOFF.md)

Le catalogue compte **260 packs complets et 1 560 fiches** en français, anglais, espagnol, allemand, italien et portugais du Brésil. Chaque symbole possède trois scènes et deux effets animés par surface visible.

## Lot du 19 décembre 2026

Les 20 nouvelles fiches ajoutent 120 pages. Le guide « Rêves de fin d’année » en ajoute six. Les trois articles réutilisent des images existantes. L’archive locale rassemble les 160 originaux des symboles, le master du guide, les prompts et les empreintes des fichiers. Les [réglages des effets](../../../data/symbol-lots/lot-260/artwork.json) et les [repères de profondeur pour Claude](../symboles-lot-260-relief.md) décrivent les ressources disponibles pour la future parallaxe.

| Contrôle | Résultat et portée |
| --- | --- |
| [Médias du site](../../../docs-src/config/site-media-verification.json) | 15 190 fichiers vérifiés sur le CDN. Les 14 239 fichiers précédents gardent les mêmes octets. |
| [Parcours du lot](../qa/symbol-packs-lot-260-20261219.json) | 20 symboles en six langues à 2 560 × 1 440 et 390 × 844. Contrôle détaillé du mouvement et des scènes en français. |
| Guide | 12 affichages du site local avec chargement des formats paysage et portrait depuis le CDN. |
| Registre | 20 validations techniques actuelles, zéro accord visuel personnel et zéro publication attestée pour ce rendu. |

Le [registre](../../../docs-src/config/symbol-rollout.json) compare chaque preuve à la version des textes, des images et du moteur de rendu. Les 240 autres symboles ont une preuve antérieure, déjà périmée avant ce lot. La campagne ciblée ne renouvelle pas ces validations. Une campagne de publication complète reste à effectuer sur le candidat définitif. Les contrôles portent sur le site local dans Chromium. Ils ne mesurent ni les performances sur téléphone réel ni le rendu de l’application native.

## Reprise

Générer le rapport avec `npm run symbols:rollout --prefix apps/site -- --out .tmp/suivi-symboles`. Actualiser le classeur et le CSV ensemble. Le classeur actuel contient 529 formules, un filtre A10:AC270 et des volets figés en C11. Vérifier les compteurs après recalcul et réouverture puis actualiser les empreintes du fichier `snapshot.json`.

La publication requiert le feu vert de Thanh. Après publication, comparer le rendu public au candidat qualifié avant de consigner son état dans le registre.

## Historique du 22 octobre

[Classeur des 240 symboles](suivi-240-symboles-6-langues.xlsx) · [Instantané](snapshot-240-20261022.json) · [267 parcours de la version d’octobre](../qa/symbols-240-site-readiness-20261022.json) · [Archive du registre](../qa/symbol-rollout-history-through-20261022.json)

Les références des anciennes sauvegardes privées figurent dans l’instantané d’octobre. Le CSV d’alors reste récupérable à la révision indiquée dans `previous.revision` du nouvel instantané. Le lot de décembre ne modifie aucune copie Drive.
