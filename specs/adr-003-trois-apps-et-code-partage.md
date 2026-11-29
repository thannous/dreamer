# ADR-003 — Trois apps au même niveau et un code partagé explicite

**Date :** 2026-11-28 · **Statut :** ACCEPTÉ (décisions de Thanh, session d'architecture du 28 novembre)
**Contexte :** base `cc361a8bc`. Lucid vient de recevoir son dossier `apps/lucid/` (#763) et le code
racine n'importe plus Lucid, hormis la feuille d'authentification (#764).

## Constat vérifiable

Noctalia publie trois apps : Dreamer (le Journal), Lucid Trainer et Meditation
([GLOSSARY.md](../GLOSSARY.md)). Leur rangement n'est pas symétrique :

- Dreamer occupe la racine : `app/` et les dossiers `components/`, `hooks/`, `context/`, `lib/`,
  `services/`, `constants/`, rangés par sorte de fichier. Le même arbre contient le code que Lucid
  utilise aussi, sans rien qui les distingue.
- Lucid vit dans `apps/lucid/` et partage le package racine avec Dreamer.
- Meditation est un package autonome dans `apps/meditation/` et n'importe rien de la racine.

Graphe d'imports sur `652a685be` (hors tests) : 243 fichiers racine sont atteints depuis Lucid,
338 seulement depuis Dreamer, 7 depuis aucune app. Une partie des 243 est le Journal lui-même,
atteint par ricochet à travers quatre imports du code commun (`EmailAuthCard` → `DreamsContext`,
`accountDeletionService`, `ThemeContext` → `storageService`, `useSleepSoundPlayer` →
`noctaliaWidgets`). Le contrôle de frontière ne regarde que les imports directs et ne le voit pas.

## Décision

1. **Trois apps au même niveau.** La cible est `apps/dreamer/`, `apps/lucid/`, `apps/meditation/`.
2. **Dreamer et Lucid restent un seul package**, celui de la racine : un `package.json`, un build,
   la variante choisie par `NOCTALIA_APP_VARIANT`. Pas de workspaces npm pour eux.
3. **Le code commun va dans `shared/`**, à la racine, rangé par domaine (par exemple `auth`,
   `design`, `subscription`, `i18n`, `storage`, `platform`) et non par sorte de fichier. La liste
   exacte des domaines est soumise à Thanh avant création.
4. **Règle de placement.** Un fichier atteint par au moins deux apps est partagé ; sinon il
   appartient à son app. Le code partagé n'importe aucune app. Quand il a besoin d'une app, c'est
   l'app qui lui fournit ce dont il a besoin (contexte, paramètre), jamais l'inverse.
5. **Même forme pour chaque app :** `apps/<app>/{app, core, features/<outil>, tests}`, celle de Lucid.
6. **Par étapes.** Chaque module va directement à sa place finale, dans sa propre PR :
   1. couper les imports qui tirent le Journal dans le code commun, puis ajouter au contrôle de
      frontière la règle du point 4 ;
   2. Journal (stockage et synchronisation) → `apps/dreamer/features/journal` ;
   3. abonnement, quotas et ports mock/réel (décisions du 28 novembre 2026) :
      - l'abonnement est commun aux deux apps → `shared/subscription/` (accès au store réel et
        mock, RevenueCat, synchro serveur, niveau d'abonnement, fournisseur et hooks) ;
      - les quotas de rêves ne servent qu'à Dreamer → `apps/dreamer/features/quota/` ;
      - l'interface de paywall de Dreamer → `apps/dreamer/features/paywall/` ; le service d'IA →
        `apps/dreamer/features/analysis/` ; le service de notification →
        `apps/dreamer/core/notifications/` ;
      - le code d'achat invité (achat sans compte, compte silencieux) part tel quel dans
        `shared/subscription/` ; l'en sortir vers Dreamer touche aux parcours d'achat et fera
        l'objet d'une PR à part, avec un essai d'achat réel ;
      - un changement dans `shared/subscription/` lance aussi les parcours e2e de Lucid ;
   4. capture → `apps/dreamer/features/capture` ;
   5. le reste des dossiers racine → `shared/` ou `apps/dreamer/` ;
   6. rangement de la racine du dépôt et de `scripts/` ;
   7. les routes de Dreamer (`app/`) en dernier. Elles peuvent rester à la racine : les en sortir
      impose à Dreamer une racine Expo Router personnalisée, ce qu'Expo déconseille
      ([TI-561](../doc_web_interne/docs/architecture/TI561-LUCID-ROUTE-ROOT.md)).
7. **Contrôles par app.** `verify:pr` reste local. Un changement dans le dossier d'une app lance
   les contrôles de cette app ; un changement dans `shared/` lance ceux de toutes les apps qui le
   consomment. Le typecheck reste une passe commune au début.
8. **Meditation reste un package autonome pour l'instant.** On décidera de son mode de partage le
   jour où un module réel sera à partager avec elle. Sa soumission 1.0.0 aux stores ne conditionne
   pas ce chantier.

## Pourquoi Meditation n'entre pas maintenant dans le package racine

Relevé du 28 novembre sur `origin/master` :

- environ 900 imports `@/` dans 191 fichiers désignent `apps/meditation/`, alors que `@/` désigne
  la racine ailleurs ;
- Metro n'accepte qu'un fichier CSS d'entrée et 41 noms de jetons sont communs aux deux apps, dont
  certains avec un sens différent (`champagne-on`) ;
- dans un package unique, les modules natifs sont liés dans tous les binaires : Skia et
  `expo-video` entreraient dans Dreamer et Lucid, environ 25 modules de Dreamer dans Meditation ;
- `mobile-release.js`, le contrôle des entrées EAS et le lanceur e2e supposent une racine de
  projet propre à Meditation ;
- les modules de même nom (`ThemeContext`, `SubscriptionContext`, services de notification et
  d'abonnement, i18n) ne sont pas des copies : rien n'est à partager aujourd'hui en dehors de la
  palette (`constants/noctaliaPalette.ts`) et des forks de `tools/`, déjà communs.

Deux voies restent ouvertes pour plus tard : troisième variante du package racine, ou workspaces
npm avec un package de code partagé. La seconde évite la réécriture des alias, le conflit de jetons
et l'exclusion manuelle des modules natifs.

## Options écartées

- **Workspaces npm pour les trois apps dès maintenant** : plusieurs semaines sur Metro, EAS, les
  patches et les lockfiles, pour un partage sans objet côté Meditation.
- **Lucid comme fonctionnalité de Dreamer** (`features/lucid/`) : Lucid est une app, pas une
  fonctionnalité.
- **`shared/` rangé par sorte de fichier** : recrée `lib/` et `services/` un niveau plus bas.
- **Un seul grand déplacement** : diff illisible, et chaque module bougerait deux fois.

## Conséquences

- Tant que les étapes 2 à 5 ne sont pas finies, la racine mélange encore code partagé et code de
  Dreamer ; l'inventaire se recalcule à partir du graphe d'imports avant chaque étape.
  Les dossiers racine `components/`, `constants/`, `context/`, `hooks/`, `lib/`, `mock-data/` et
  `services/` sont désormais vides : les listes de contrôle (lint, Jest, zones e2e, frontières,
  audit de sécurité, `global.css`) ne les nomment plus, et le contrôle d'hygiène du dépôt
  (`scripts/check-repository-hygiene.cjs`) refuse un nouveau fichier suivi sous l'un d'eux.
- La seule exception à la règle « la racine n'importe pas Lucid » reste la feuille
  d'authentification (`scripts/check-monorepo-boundaries.js`).
- `global.css` n'exclut plus tout `./apps` de la détection des classes Uniwind : depuis le
  déplacement du paywall (premier composant Uniwind sous `apps/dreamer/`), seuls `apps/meditation`
  et `apps/site` sont exclus, et `apps/dreamer` est une racine de détection déclarée.
- Le point d'entrée `index.ts` est commun aux deux apps. Ce que Dreamer y charge pour lui seul
  (sa tâche de réponse aux rappels) est remplacé par un module vide dans le build Lucid
  (`DREAMER_ONLY_FILES`, `scripts/metro-native-stubs.js`). Le contrôle de frontière part d'`index.ts`
  et des fichiers de Lucid : le bundle de Lucid ne contient aucun fichier de `apps/dreamer/`.
  `verify:pr` lance ce contrôle à chaque PR (décision de Thanh, 28 novembre 2026) ; c'est ce qui
  permet à un changement sous `apps/dreamer/` de ne faire monter que la version de Dreamer
  (`scripts/mobile-release.js`).
- Les contrôles de livraison (portées de `verify:pr`, zones e2e, lint, Jest) suivent chaque
  déplacement dans la même PR, avec la justification écrite.
