# Contrat de cohérence des couleurs Noctalia

La direction du 6 novembre 2026 unifie les couleurs de Dreamer, Lucid et
Meditation. Les peintures, la navigation et les contenus restent propres à
chaque produit. Les rôles typographiques restent Fraunces pour les titres,
Outfit pour l’interface et Lora pour les passages éditoriaux.

Le [générateur](../../../scripts/generate-theme-css.mjs) et les
[correspondances de couleurs](../../../scripts/check-brand-tokens.js)
conservent le sens propre à chaque application de `champagne-on`.

Le [contrat de marque](../../../specs/noctalia-brand-contract.md) décrit les
responsabilités de chaque produit.

Le contrôle ne certifie ni les contrastes de chaque écran, ni les thèmes des
univers Meditation, ni les animations, ni le rendu sur appareil. Les tests de
contraste existants et la qualification native restent distincts.

## Preuves du lot initial (PR #118)

Validation locale sur la base `eee5f80cf`, Node 24.19.0 :

- 136 comparaisons Journal/Lucid et 45 Meditation (dont les valeurs par défaut
  CSS), soit 181 au total ; aucune divergence sur les mappings contrôlés.
- Dix tests de mutation verts via le projet Jest Node : divergences et absences
  de tokens, thèmes, normalisation, expressions non prises en charge et blocs
  CSS ambigus. Les deux tests existants de contraste sont également verts.
- Lint complet des deux produits vert : zéro erreur ; le lint racine rapporte
  60 avertissements sur les fichiers existants. ESLint ciblé du nouveau code vert.
- Commande Meditation exécutée dans une fixture sans package ni dépendances
  racine : 45 comparaisons vertes avec les seules dépendances Meditation.
- Revue indépendante du code final validée, aucun défaut actionnable restant.

Aucune palette, feuille CSS, dépendance ou configuration native n'a été modifiée.
Les preuves sont locales ; la CI de la PR constitue une vérification distincte.

## Suivi de revue de la PR #118

Trois remarques publiées après fusion ont motivé un correctif sur la base
`77f49c0b4` :

- 52 comparaisons supplémentaires couvrent les surfaces Morning et Afterglow.
  Les miroirs TypeScript utilisent maintenant les couleurs CSS de ces ambiances.
- Une couleur CSS non enregistrée fait échouer le contrôle.
- Les variantes CSS de composants/utilitaires ne sont plus interprétées comme
  des palettes. Les doublons dans le véritable scope des palettes restent refusés.

Preuves locales : 233 comparaisons, 22 tests dans trois suites, types application
et tests, lint ciblé et revue indépendante verts. Une comparaison des objets
runtime complets avant/après conserve les quatre combinaisons Dark/Light et
mode binaire.

Prévisualisation web mock effectuée sur l'onboarding Lucid avec les paramètres
`ambience=morning` et `ambience=afterglow`. Les deux écrans se rendent. Un défaut
visuel distinct reste à traiter : les titres Morning sombres sont peu lisibles
sur l'illustration nocturne derrière l'onboarding. Cela n'est pas une validation
de contraste de cet écran ; le rendu natif n'a pas été qualifié dans ce lot.
