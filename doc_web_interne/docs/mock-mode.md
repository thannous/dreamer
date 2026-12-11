# Mock Mode — Quick Start

## Noctalia QA

Dans **Réglages → Environnement QA**, choisis **Mock** pour un compte et des réponses
simulés ou **Réel** pour le compte et les services du profil courant. Le choix reste
sur l’appareil. Le sélecteur est aussi disponible au début de l’accueil QA.
Noctalia recharge la session Expo et retrouve la connexion réelle au retour en mode Réel.

Utilise le profil QA habituel avec ses accès existants. Pour démarrer Metro sur iPhone
avec le client Noctalia QA déjà installé :

```sh
NOCTALIA_DREAMER_QA_BUILD=1 mise exec -- npm run start:teststore -- --dev-client --lan
```

Dans **Réglages**, la version affiche aussi le commit au démarrage de Metro, par exemple
`4.1.0 (28) · QA 8f4d6c1b`. Le numéro entre parenthèses identifie le build installé sur
l’iPhone. Après une mise à jour Git, relance Metro pour actualiser le repère.

À l’ouverture de **Réglages**, au retour au premier plan puis chaque minute sur cet
écran, Metro actualise `origin/master` et compare les commits avec le repère chargé.
Les demandes rapprochées partagent un résultat pendant 15 secondes.

- **À jour avec master** signifie que tous ses commits sont inclus. **(+1 en QA)**
  indique un commit supplémentaire dans la version de test.
- **2 commits de retard sur master** indique le nombre de commits absents, même si
  la QA a ses propres changements.
- **Statut de master inconnu** apparaît si la comparaison échoue, notamment hors
  connexion ou si le serveur et l’app n’ont plus le même repère. Recharge alors
  l’app depuis le serveur QA et rouvre les réglages.

Cette vérification ne modifie ni les fichiers du worktree ni le profil Expo.
Elle ne tient pas compte des modifications locales non commitées.

Le parcours TesterArmy vérifie le passage en Mock, la persistance du choix et le retour
à la même session sur une pile Supabase jetable :

```sh
E2E_QA_ENVIRONMENT=1 mise exec -- npm run test:e2e:backend
```

## Standalone profiles

Start the app with the tracked mock profile:

```sh
mise exec -- npm run start:mock
```

The canonical runner loads `.env.mock` for this process and selects the simulated
services. It handles profile loading on Windows, macOS and Linux; copying profile
files into `.env.local` is unnecessary.

For a web preview:

```sh
mise exec -- npm run start:mock -- --web
```

Use the existing guest, new-user, existing-user and Plus personas exposed by the
mock sign-in controls. The existing-user profile loads the catalogue from
[apps/dreamer/core/mock-data/predefinedDreams.ts](../../apps/dreamer/core/mock-data/predefinedDreams.ts). Normal mock storage
is in memory. To exercise persistence across reloads, start the dedicated profile:

```sh
mise exec -- npm run start:mock:dogfood -- --web
```

`EXPO_PUBLIC_MOCK_PERSISTENCE=true` enables the mock persistence implementation;
profile switches remain deliberate fixture changes. Some fixture images use
remote URLs, so media availability also depends on those sources.

To select the real runtime profile:

```sh
mise exec -- npm run start:real
```

This loads your own `.env.real` through the same runner. That file is private: Git
ignores it and the repository ships no copy. Credentials and backend readiness
follow the [backend guide](../../supabase/README.md).

The mock journeys exercise simulated authentication, analysis, notifications and
purchase behavior. Native storage, real backend access and purchase transactions
have their own qualification paths in [repository operations](repository-operations.md).

For fixtures and generators, use [apps/dreamer/core/mock-data/README.md](../../apps/dreamer/core/mock-data/README.md).
The runtime profile implementation lives in [scripts/expo-safe-runner.js](../../scripts/expo-safe-runner.js);
[AGENTS.md](../../AGENTS.md) holds the repository rules.
