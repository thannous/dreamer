# Validation

`verify-local.config.mjs` porte la liste des contrôles et les chemins qui les
déclenchent. Deux lanceurs la lisent :

| Quand | Lanceur | Rôle |
| --- | --- | --- |
| Pull request | GitHub Actions, `scripts/ci-checks.mjs` | Décide si la PR peut être fusionnée |
| Après fusion sur `master` | GitHub Actions, `scripts/ci-checks.mjs --full` | Rejoue tout ; personne ne l'attend |
| Avant une publication | `npm run verify:release` ou `verify:release:site`, sur une machine | Écrit la preuve qu'exigent les commandes de publication |

## Livrer une pull request

1. Pousser la branche et ouvrir la PR. Le hook refuse en quelques secondes les
   secrets, les fichiers interdits ou trop lourds et un push direct sur `master`.
   Il ne lance aucun test et n'attend aucune preuve locale.
2. GitHub Actions vérifie la fusion de la branche avec `master` : les contrôles que
   le diff touche, et toute la suite Jest. Un nouveau push annule le run précédent.
3. En cas d'échec, tout est dans un seul run. Le résumé donne la fin de chaque
   sortie et la commande qui la reproduit, sur n'importe quel système :

   ```sh
   node scripts/ci-checks.mjs run <contrôle>
   ```

4. Un seul nom compte pour la fusion : `CI`. Il passe si tous les autres passent.

`npm run verify:pr` lance les mêmes contrôles dans une copie isolée du commit.
C'est une réponse anticipée facultative, jamais un passage obligé.
`npm run verify:pr -- --plan` montre ce qui serait lancé.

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
