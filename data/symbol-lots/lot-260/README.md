# Lot 260 : 20 symboles et le guide « Rêves de fin d'année »

Textes prêts, pas encore branchés au dictionnaire. Le lot attend ses images : sans elles,
`npm run docs:check` s'arrête sur « missing dedicated image in symbol-image-assets.json » pour
chacune des 20 fiches. Les prompts et le format des images sont dans
[symboles-lot-260-handoff-codex.md](../../../doc_web_interne/docs/symboles-lot-260-handoff-codex.md).

## Ce que contient le dossier

| Fichier | Rôle |
| --- | --- |
| `images.json` | Les 20 symboles dans l'ordre du lot, leurs trois scènes et l'illustration du guide |
| `symbols/<id>.json` | Une fiche par symbole, six langues (en, fr, es, de, it, pt) |
| `guide.json` | Le guide, au format d'une entrée de `docs-src/static/data/curation-pages.json` |

Les 20 identifiants : christmas, party, family, fireworks, cake, alcohol, travel, dancing, lottery,
jewelry, urinating, eggs, meat, insects, wedding-dress, fruit, cleaning, smoking, period, bull.

### Format d'une fiche

```json
{
  "id": "bull",
  "category": "animals",
  "priority": 2,
  "relatedSymbols": ["cow", "horse", "chase", "attack", "lion"],
  "relatedArticles": { "en": "...", "fr": "..." },
  "locales": {
    "fr": {
      "slug": "taureau",
      "name": "Taureau",
      "seoTitle": "...",
      "documentTitle": "...",
      "documentMetaDescription": "...",
      "shortDescription": "...",
      "askYourself": ["...", "...", "..."],
      "faq": [["question", "réponse"]],
      "p": ["<strong>...</strong> ...", "...", "..."],
      "variations": [["titre", "texte"]]
    }
  }
}
```

- `relatedArticles` est facultatif (seul `alcohol` en a un, vers l'article sur l'alcool).
- `p` contient les trois paragraphes de l'interprétation. Le troisième cite d'autres symboles avec
  `[[s:<id>|<libellé>]]`, que l'intégration transforme en liens. Le portugais n'a pas de liens.
- Les textes sont saisis avec des espaces simples et des apostrophes droites. L'intégration pose les
  espaces insécables du français et les apostrophes typographiques de l'italien, puis ajoute le
  paragraphe « Méthode » de chaque langue (pas en portugais), comme sur les fiches existantes.
- Les trois premières variations anglaises portent le nom des trois scènes de `images.json`.

## Brancher le lot

À faire une fois les 20 packs d'images et l'illustration du guide créés.

1. Vérifier sans rien écrire, puis intégrer :

   ```bash
   node scripts/integrate-symbol-lot.mjs data/symbol-lots/lot-260 --check
   node scripts/integrate-symbol-lot.mjs data/symbol-lots/lot-260
   ```

   Le script ajoute les 20 entrées à `data/dream-symbols.json` (compteurs à 260, `lastUpdated` et
   `modifiedAt` à la date du jour, ou `--date AAAA-MM-JJ`), les textes longs à
   `data/dream-symbols-extended.json` et le guide à `docs-src/static/data/curation-pages.json`
   (`--no-guide` pour le laisser de côté). Il refuse un lot incomplet ou déjà intégré en partie.

2. `npm run symbols:dictionary:sync` : régénère `data/app/` et
   `supabase/functions/api/lib/dreamSymbolIds.ts`.

3. Images, par la chaîne habituelle des packs : `docs-src/config/symbol-image-assets.json`,
   `constants/symbolIllustrations.ts`, les configs d'atlas et de scènes, `docs-src/config/symbol-rollout.json`,
   et `"guide.holiday-winter-dream-symbols": "holiday-winter-dream-symbols-v1"` dans
   `docs-src/config/page-illustrations.json`.

4. `npm run docs:build`, commit, puis `node scripts/check-public-url-stability.js --extend-baseline`
   sur un arbre propre : la base d'URL passe de 1939 à 2065 chemins (120 fiches et 6 pages de guide).

5. Compteurs écrits en dur à mettre à jour :

   | Fichier | Avant | Après |
   | --- | --- | --- |
   | `scripts/lib/content-hub-registry.test.js` (lignes 179 et 184) | 240 symboles | 260 |
   | `scripts/docs-partial-coverage.test.js` (lignes 124 à 128) | 248 entrées, 10 guides | 268, 11 |
   | `tools/e2e/tests/site.web.e2e.ts` (lignes 1238 et 1248) | 240 résultats | 260 |
   | `tools/e2e/tests/dreamer-symbol-dictionary.web.e2e.ts` | nombre à la lettre D | « Danser » s'y ajoute |
   | `shared/i18n/locales/*.ts`, `release_notes.symbols.*` | « 240 symboles » | à décider avec Thanh |

   Les commentaires qui parlent des « 240 packs » (`site.web.e2e.ts`, `site-atlas.web.e2e.ts`,
   `symbol-rollout-report.mjs`, `atlas-workflow-cases.mjs`) et `NEW_SYMBOL_PACKS` dans
   `tools/e2e/site-fixtures.ts` suivent la chaîne des packs.

6. `npm run docs:check`, puis `npm run verify:pr`.

Déjà fait dans la PR des textes : le motif de fond de chaque fiche
(`scripts/lib/docs-components/reverie-themes.js`), sans lequel la page n'est pas générée.

## Essai du 19 décembre 2026

Intégration jouée sur une branche locale jetable, puis supprimée :

- `check-content-release-gates` : passé, « 260 fully localized symbols, 1566 extended symbol locales ».
- `docs:build` : 1560 fiches, 54 pages de guide, 2065 pages, 0 erreur.
- Extension de la base d'URL : 126 chemins ajoutés, aucun retiré.
- `docs:check` : s'arrête comme prévu sur les 20 images manquantes, rien d'autre avant.
- Tests : seuls les deux compteurs du tableau ci-dessus échouent.

## Avant toute mise en ligne

L'envoi des images sur le stockage demande une clé d'écriture que seul Thanh peut autoriser
([site-media-storage.md](../../../doc_web_interne/docs/site-media-storage.md)). La publication du
site attend son feu vert.
