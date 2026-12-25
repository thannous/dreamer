# Validation

`verify-local.config.mjs` porte la liste des contrôles de GitHub Actions et des
publications, et les chemins qui les déclenchent.

| Quand | Lanceur | Rôle |
| --- | --- | --- |
| Pendant le travail et à chaque push | `npm run verify:pr`, `scripts/verify-pr.mjs` | Répond en quelques secondes, sans aucun test |
| Pull request | GitHub Actions, `scripts/ci-checks.mjs` | Décide si la PR peut être fusionnée |
| Après fusion sur `master` | GitHub Actions, `scripts/ci-checks.mjs --full` | Rejoue tout ; personne ne l'attend |
| Avant une publication | `npm run verify:release` ou `verify:release:site`, sur une machine | Écrit la preuve qu'exigent les commandes de publication |

## Livrer une pull request

1. Pousser la branche et ouvrir la PR. Le hook lance `verify:pr` et refuse un push
   direct sur `master`.
2. GitHub Actions vérifie la fusion de la branche avec `master` : les contrôles que
   le diff touche, et toute la suite Jest. Un nouveau push annule le run précédent.
3. En cas d'échec, tout est dans un seul run. Le résumé donne la fin de chaque
   sortie et la commande qui la reproduit, sur n'importe quel système :

   ```sh
   node scripts/ci-checks.mjs run <contrôle>
   ```

4. Un seul nom compte pour la fusion : `CI`. Il passe si tous les autres passent.

## `npm run verify:pr`

Il lit ce qui a changé depuis `origin/master`, fichiers non commités compris :
secrets et fichiers interdits, types, lint des fichiers modifiés, frontières entre
les apps, couleurs de marque, chemins nommés. Compter 2 à 6 secondes.

- **Aucun test.** GitHub Actions les lance tous. Pour en essayer un :
  `npm run test:file -- <fichier>`.
- **Un contrôle n'y entre que s'il répond en quelques secondes** sur Linux, macOS et
  Windows. Au bout de 20 secondes, ceux qui restent sont arrêtés et laissés à
  GitHub Actions, et la sortie le dit.
- **Au push**, un secret ou un fichier interdit bloque toujours. Une erreur de types
  ou de lint bloque, sauf si des changements non commités peuvent l'expliquer. Sans
  dépendances installées, seuls les secrets sont lus.

## Linux, macOS et Windows

L'équipe travaille sur les trois, et aucun n'est la référence des autres. Un
contrôle, un test, un script ou une consigne marche sur les trois, sans WSL :
Node plutôt qu'un outil propre à un système, `path` et `os.tmpdir()` plutôt que
des chemins écrits à la main.

Les contrôles sans navigateur tournent sur les trois systèmes sur `master`, et
dans toute PR qui touche l'outillage (`TOOLING` dans `scripts/ci-checks.mjs`), où
macOS et Windows ne lancent que les tests Jest liés au diff. Un
test qui ne marche que sur un système se corrige ; il ne se saute pas.

Une exception demeure : le runtime Supabase natif du parcours backend de
`verify:release` n'existe pas sous Windows. Voir
[la qualification du backend](e2e-backend-qualification.md).

## Garder la CI rapide

- Un runner coûte un checkout et une installation, et le compte en lance 20 à la
  fois pour toutes les PR. Un contrôle court rejoint un runner existant (`LANES`).
- Un contrôle déclare ses chemins (`when`). Sans eux, il tourne sur toutes les PR.
- Un test instable se corrige ou se retire. Il ne se relance pas jusqu'au vert.
- La suite Jest tourne en entier (deux minutes). Des tests lisent des fichiers
  qu'aucun import ne relie : les choisir d'après le diff en laissait casser.
- Mesurer avant d'ajouter un cache. `npm ci` prend 40 s et n'en a pas besoin ; les
  images publiées du site (1,1 Go) en ont un, que `master` enregistre.

## Avant une publication autorisée

Lancer sur le SHA exact de `master` `npm run verify:release` pour l'application,
`npm run verify:release:site` pour noctalia.app, ou les deux si les deux partent.
Un run de GitHub Actions ne remplace pas cette preuve (`externalSources: []`).

`verify:release` utilise `release --target app`. Les contrôles `app` sont le
build web, `e2e-backend` et les campagnes Dreamer/Lucid/Meditation.
`verify:release:site` utilise `release --target site` : les mêmes contrôles
communs, plus la campagne site. Seuls les contrôles de performance de
l'application, Meditation et les deux sélections de parcours de l'application
gardent leur périmètre de PR pour cette cible seule. Sur le sommet de
`origin/master`, la comparaison porte sur le premier parent de la livraison.
Un échec encore ouvert ou une base inconnue impose de rejouer le contrôle.
Une publication du site exige sa cible, une publication de l'application la
cible `app` ; deux runs réussis sur le même SHA couvrent les deux.

Une installation manquante (Deno, runtime Supabase natif, TesterArmy) laisse une
preuve `incomplete`, jamais un succès. Exécuter le contrôle sur une machine
équipée et fournir sa preuve avec
`--external <contrôle>="owner-machine: <hôte> <note> on <SHA>"` si nécessaire.
Les builds EAS et les vérifications sur appareil restent des preuves séparées,
avec leurs autorisations et prérequis de plateforme.

`scripts/verify-local-config.test.js` fige la liste des commandes de l'ancienne CI
(`FORMER_CI_STEPS`) : une release doit toutes les exécuter.
`scripts/deploy-switches.test.mjs` vérifie qu'aucun workflow ne publie et que les
déploiements Git de Vercel restent désactivés.

## Mesurer l'installation des outils E2E

```sh
npm run test:testerarmy:benchmark
npm run test:testerarmy:benchmark -- --runs 1
```

Le benchmark compare Chromium complet et headless sur des installations isolées
de `tools/e2e`. Ses résultats vont dans `.tmp/e2e-benchmark/results/`. Comparer
les variantes d'un même run, jamais deux machines. Il ne valide pas l'application.
