# Modèles du site Noctalia

Le contenu localisé fournit le texte, l’image et les repères de lecture. Le [générateur](../../scripts/lib/docs-renderer.js) assemble les composants dans [le cadre commun](base.html) au moment du build. Les pages de `docs/` sont générées.

## Créer un article

1. Copier [le modèle d’article](blog-article.example.md) dans `docs-src/content/blog/blog.<identifiant>/` avec une édition par langue du blog (`fr.md`, `en.md`, `es.md`, `de.md`, `it.md`). Garder le même `pageId` et renseigner la langue, le slug et les métadonnées de chaque édition, y compris les dates, le partage et le JSON-LD.
2. Choisir une illustration distincte et son texte alternatif. Faire correspondre la source de l’image dans `figure` et `preloadImage`. Pour utiliser une peinture du catalogue, renseigner la clé de l’article dans [les couvertures](../config/blog-covers.json) avec `symbol` ou `illustration` et les textes alternatifs localisés. Garder la figure source. Contrôler le cadrage et la diversité des images dans la grille, le carrousel, la page et le partage.
3. Écrire un seul `h1`, une introduction, une réponse courte et les chapitres. Conserver `aria-labelledby="quick-answer-title"` sur la réponse et l’identifiant correspondant sur son titre. Dans la section `prose`, donner des identifiants durables aux `h2`, y compris aux sources. Garder les anciennes ancres lors d’une mise à jour. Le sommaire se construit à partir des titres.
4. Ajuster au besoin `reading.topic` (thème), `reading.minutes` (entier) et `reading.title` (deux fragments du titre affiché, le second en italique). Sans variante, le lecteur reprend le `h1`. Le titre de référencement est indépendant.
5. Vérifier le lieu associé par [territoryFor](../../scripts/lib/docs-components/atlas-readings.js). Le menu et la barre de lecture partagent cette correspondance. Les listes `regions` définissent les suggestions de la carte. Pour classer un article sans remplacer une suggestion, compléter la règle du territoire.

## Où modifier une section

| Besoin | Source partagée |
| --- | --- |
| Page éditoriale hors blog | [Exemple de page](page.example.md), [métadonnées](front-matter.example.json) et [configuration](../config/) |
| Navigation et pied de page | [Navigation](../../scripts/lib/docs-components/navigation.js), [rubriques](../../scripts/lib/docs-components/exploration.js), [pied de page](../../scripts/lib/docs-components/footer.js) et [traductions](../locales/) |
| Titre, crédits, illustration et sommaire | [Composants de lecture](../../scripts/lib/docs-components/reading-sections.js) |
| Extraction de la réponse, du chapô et des chapitres | [Adaptation du contenu](../../scripts/lib/docs-components/reading.js). Les anciennes éditions gardent leurs sommaires rédigés à la main. |
| Couleurs, typographie et espacements | [Variables communes](../static/css/system/tokens.css) et [mise en page des articles](../static/css/system/reading.css) |
| Chapitre actif et changement de largeur | [Navigation de lecture](../static/js/blog-article.js). Les liens d’ancre restent utilisables sans script. |
| Carte et lecture de l’Observatoire | [Édition immersive](../../scripts/lib/docs-components/observatory.js) et [libellés localisés](../../scripts/lib/docs-components/observatory-copy.js) |

Les articles ordinaires utilisent `layout: blogArticle` et `ogType: article`. Les pages de sélection et l’Observatoire gardent leur composition dédiée. Pour ajouter une section réutilisable, la rendre dans un composant du générateur et la tester sur [les éditions de référence](../../scripts/lib/docs-components/observatory.test.js).

## Vérifier

```sh
npm run docs:build
npm run docs:check
```

Avec [le serveur local](../README.md#preview-changes-live), vérifier la réponse, les crédits, le sommaire, les liens vers les sources et le retour à la carte. Sur téléphone, sélectionner un chapitre puis essayer le retour du navigateur. Sur ordinateur, contrôler le chapitre actif et la lisibilité du texte près de l’image.
