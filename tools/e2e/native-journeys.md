# Dreamer : parcours natifs et reconnaissance depuis un fichier QA

Le lot initial comptait sept cas, dont six sélectionnés sur Android et cinq sur iOS.
Son rapport historique distingue résultats frais, preuves réutilisées et exclusions.
Pour la sélection actuelle, voir [le lanceur](../../scripts/release-simulators.mjs).

| Parcours | Preuve attendue | Sélection |
| --- | --- | --- |
| Refus puis réautorisation du microphone | Brouillon et sauvegarde | `--tag native-microphone-permission` |
| Fichier vocal QA | Repères reconnus avant correction | `--tag native-speech-file` |
| Hors ligne | Reconnexion et synchronisation unique | `--tag native-real-sync` |
| Invité et connexion | Séparation des comptes | `--tag native-real-account` |
| Analyse et chat | Reprise après interruption ou accusé perdu | `--tag native-recovery` |

Sources : [voix](tests/dreamer-voice.mobile.e2e.ts), [synchronisation et comptes](tests/dreamer-sync-account.mobile.e2e.ts), [reprise analyse et chat](tests/dreamer-recovery.mobile.e2e.ts).

La configuration native exige le correctif `079ea1cbd` ou un descendant : les accès directs `process.env.EXPO_PUBLIC_*` sont intégrés par Expo dans le bundle, alors que les anciens alias et accès `process?.env` conservaient silencieusement le fallback. Le profil QA inscrit aussi explicitement le backend local dans `expo.extra`, sans reprendre le fallback hébergé. Les anciens binaires antérieurs à cette correction ne qualifient pas ce lot.

Le proxy coupe seulement l’accès au backend local. Auth, Postgres et stockage
natif restent réels. Le transport IA est déterministe. Cette preuve ne qualifie
ni la qualité du modèle ni un service déployé.

Le moteur Android a rendu « boat » par « bowed ». Le test utilise donc les
repères de début et de fin du fichier. La reconnaissance du fichier et le
changement de permission ne qualifient ni la dictée en direct ni le microphone.

## Préparation locale

Depuis un worktree isolé, avec les dépendances correspondant aux lockfiles :

```sh
mise exec -- npm ci
mise exec -- npm run test:testerarmy:setup
mise exec -- npm run test:testerarmy:typecheck
mise exec -- npm run test:testerarmy:guards
EXPO_OFFLINE=1 mise exec -- npx expo install --check
```

Cette campagne utilise `EXPO_OFFLINE=1` pour le contrôle Expo et les builds : la compatibilité est évaluée avec les métadonnées du SDK Expo épinglé. Le contrôle en ligne proposait 22 mises à jour de correctifs qui ne sont pas une condition de cette campagne ; aucune mise à jour implicite n’est effectuée.

Utiliser un Simulator et un AVD dédiés et disponibles ; jamais une installation personnelle. Le profil porte le bundle distinct `com.tanuki75.noctalia.qa`, les services mock sont désactivés et les OTA sont désactivées. Android exige Java 17 et le SDK Android ; iOS exige Xcode et CocoaPods. Ne pas définir `E2E_WORKERS` : un seul worker pilote chaque appareil.

Le serveur et les deux comptes synthétiques sont partagés par la campagne : **exécuter iOS puis Android, jamais simultanément**. Le runner prend un verrou par appareil **et un verrou par identifiant de pile** (`native-backend-lock`), puis les libère après fermeture du SDK ; une seconde exécution sur la même pile est refusée. Le pilote API ne prend pas ce verrou : le lancer uniquement en dehors des runs natifs.

Avant **chaque** run, fermer l’app `com.tanuki75.noctalia.qa` sur l’autre plateforme partageant cette pile : le verrou bloque les runners concurrents, mais ne termine pas une app restée vivante, dont une ancienne file peut encore synchroniser.

La [fixture](native-backend-fixtures.ts) réinitialise uniquement l’app QA
et les deux comptes jetables de la pile. Supprimer les rêves seuls ne remet
pas le compteur de création à zéro.

Choisir un répertoire privé neuf ; le démarreur refuse un dossier existant. Garder le terminal A actif jusqu’à la fin de tous les runs :

```sh
export NOCTALIA_NATIVE_QA_DIR=/private/tmp/noctalia-native-journeys-rerun-20261022
mise exec -- node tools/e2e/native-backend-stack.mjs \
  --output "$NOCTALIA_NATIVE_QA_DIR" \
  --port 31283 --functions-origin http://127.0.0.1:31284
```

Attendre la ligne JSON `ready: true`. Dans les autres terminaux, reprendre **le même** chemin :

```sh
export NOCTALIA_NATIVE_QA_DIR=/private/tmp/noctalia-native-journeys-rerun-20261022
export E2E_NATIVE_BACKEND_MANIFEST="$NOCTALIA_NATIVE_QA_DIR/manifest.json"
export E2E_NATIVE_JOURNEYS=1
```

Terminal B, après la disponibilité de la pile :

```sh
mise exec -- deno cache --no-config tools/e2e/test-support/native-recovery-api.ts
mise exec -- deno run --no-config --cached-only \
  --allow-net=127.0.0.1,deno.land:443 --allow-read --allow-env \
  tools/e2e/test-support/native-recovery-api.ts
```

L’import ImageScript initialise son WASM épinglé depuis `deno.land`. Le serveur révoque cette permission avant d’accepter des requêtes ; l’exécution des parcours reste limitée au backend local et au fournisseur déterministe en mémoire. Attendre `Native recovery API ready on loopback:31284` et conserver ce terminal actif. Ne pas démarrer deux serveurs sur le même port.

Pilote préalable, sans appareil et sans le compter comme validation native :

```sh
E2E_NATIVE_RECOVERY_PILOT_OUTPUT="$NOCTALIA_NATIVE_QA_DIR/recovery-pilot-result.json" \
  mise exec -- node tools/e2e/test-support/native-recovery-pilot.mjs
```

Le pilote vérifie réellement admission, complétion, idempotence et quotas, écrit un reçu avec l’identité des sources et retire seulement ses propres lignes de fixture.

## Génération et builds identifiés

Générer uniquement dans ce worktree si les projets natifs compatibles n’existent pas. Charger le profil public local avant la génération :

```sh
set -a
. "$NOCTALIA_NATIVE_QA_DIR/expo.env"
set +a
export NOCTALIA_DREAMER_QA_BUILD=1
export EXPO_PUBLIC_NATIVE_QA_AUDIO=true
export NOCTALIA_APP_VARIANT=noctalia
export EXPO_PUBLIC_APP_VARIANT=noctalia
mise exec -- npx expo prebuild --no-install --platform all
(cd ios && pod install)
```

Un problème de téléchargement des dépendances binaires CocoaPods a été constaté sur cette machine. Des caches locaux correspondant exactement aux versions verrouillées peuvent permettre une reprise ; conserver ce diagnostic dans le rapport de build. Aucun chemin de cache privé ni substitution de version n’est requis par ce runbook.

Le runner charge lui-même `expo.env` depuis le manifeste pour le build `local-backend`. Ne pas ajouter `E2E_BUILD_ENV_FILE`. Garder la même pile vivante pendant les deux builds et leurs runs : un reçu lie le binaire à son identifiant de pile et à sa clé publique ; une nouvelle pile demande de nouveaux builds.

Android, pour l’AVD ARM64 de cette campagne. Le JDK 17 est installé par mise sur cette machine ; adapter ce chemin à son propre JDK 17 installé, sans supposer que `java_home` le répertorie :

```sh
export JAVA_HOME='/Users/timax/.local/share/mise/installs/java/temurin-17.0.20+101'
EXPO_OFFLINE=1 E2E_BUILD_PROFILE=local-backend \
  E2E_BUILD_COMMAND='["./gradlew",":app:assembleRelease","--no-daemon","--max-workers=2","-PreactNativeArchitectures=arm64-v8a"]' \
  E2E_RELEASE_BINARY=android/app/build/outputs/apk/release/app-release.apk \
  mise exec -- npm run test:testerarmy:mobile -- dreamer android build
```

iOS, avec l’UDID alloué à cette campagne ; adapter l’UDID si la cible dédiée a changé :

```sh
EXPO_OFFLINE=1 E2E_BUILD_PROFILE=local-backend \
  E2E_BUILD_COMMAND='["xcodebuild","-workspace","ios/NoctaliaQA.xcworkspace","-scheme","NoctaliaQA","-configuration","Release","-sdk","iphonesimulator","-destination","id=0220EB9F-6117-4F95-BAF6-D2D9BAF2C6FD","-derivedDataPath","ios/build/journeys","-jobs","2","CODE_SIGNING_ALLOWED=YES","CODE_SIGN_IDENTITY=-","build"]' \
  E2E_RELEASE_BINARY=ios/build/journeys/Build/Products/Release-iphonesimulator/NoctaliaQA.app \
  mise exec -- npm run test:testerarmy:mobile -- dreamer ios build
```

Conserver `ios/build/journeys` : les sorties y sont exclues des entrées natives, contrairement à un dossier voisin nommé `ios/build-journeys`. Chaque build réussi affiche son chemin exact `release.json`. Le binaire est archivé dans le dossier immuable du build. Ne pas modifier les sources pendant une exécution ; les identités de source et de binaire restent celles du reçu et du run.

## Exécution séquentielle des parcours

Remplacer `IOS_BUILD_RUN` et `ANDROID_BUILD_RUN` par les dossiers exacts affichés par les builds. Ces variables ne désignent jamais un fichier « latest » :

```sh
export NOCTALIA_IOS_RELEASE=tools/e2e/.e2e/dreamer-ios/IOS_BUILD_RUN/release.json
export NOCTALIA_ANDROID_RELEASE=tools/e2e/.e2e/dreamer-android/ANDROID_BUILD_RUN/release.json
```

Les commandes de fermeture ci-dessous visent uniquement le bundle QA sur les deux cibles dédiées de cette campagne, jamais une installation personnelle. Attendre la fin complète du runner précédent. Si l’autre cible est arrêtée, confirmer cet état ; si elle est active, terminer son app QA avant de poursuivre. Ne pas remplacer cette fermeture par une désinstallation ou un effacement d’une app personnelle.

Fermer l’app QA Android, puis lancer la sélection iOS sur le Simulator dédié.
La reconnaissance du fichier iOS reste hors qualification.

```sh
adb -s emulator-5560 shell am force-stop com.tanuki75.noctalia.qa

E2E_DEVICE=0220EB9F-6117-4F95-BAF6-D2D9BAF2C6FD \
  E2E_RELEASE_RECEIPT="$NOCTALIA_IOS_RELEASE" \
  mise exec -- npm run test:testerarmy:mobile -- dreamer ios run \
  --install-release --exclude-tag native-real-dictation --exclude-tag native-speech-file
```

Après fermeture complète du runner iOS, terminer aussi son processus QA avant
de lancer la sélection Android sur l’AVD dédié.

```sh
xcrun simctl terminate 0220EB9F-6117-4F95-BAF6-D2D9BAF2C6FD com.tanuki75.noctalia.qa

E2E_DEVICE=emulator-5560 E2E_AVD_NAME=Noctalia_Journeys_QA \
  E2E_RELEASE_RECEIPT="$NOCTALIA_ANDROID_RELEASE" \
  mise exec -- npm run test:testerarmy:mobile -- dreamer android run \
  --install-release --exclude-tag native-real-dictation
```

Avant de revenir à iOS, refaire la fermeture ciblée Android :

```sh
adb -s emulator-5560 shell am force-stop com.tanuki75.noctalia.qa
```

Attendre l’arrêt du run. Si `simctl terminate` indique que l’app est déjà
arrêtée, consigner le constat. Résoudre toute autre erreur avant de poursuivre.
Le runner gère son propre `adb reverse`. Ne pas créer de mapping manuel.
Vérifier séparément le [profil embarqué](native-embedded-config.test.mjs)
et le résultat fonctionnel.

Pour une reprise ciblée sur la même plateforme et le même reçu, remplacer les options `--exclude-tag` de l’exemple par l’un des tags du tableau. Fermer auparavant l’app QA de l’autre plateforme, comme ci-dessus. Une tentative `--tag native-speech-file` sur iOS produit sa propre preuve ; son exclusion de la sélection courante reste explicite jusqu’à qualification. `--tag native-recovery` sélectionne deux cas ; ajouter `--grep 'queued real analysis'` ou `--grep 'real chat retries'` pour n’en exécuter qu’un. Omettre `--install-release` si le binaire identifié est déjà installé. Garder `E2E_NATIVE_JOURNEYS=1` et le manifeste dans l’environnement.

Le cas `native-real-dictation` reste hors sélection : le build actuel fournit un fichier au moteur vocal et ne peut pas qualifier l’injection microphone. Son exclusion n’est pas un succès.

## Écrire une étape native

- Un contrôle qui vient d’arriver par un défilement ou une feuille se touche avec `tapWhenStill` ([native-settle.ts](native-settle.ts)), une fois immobile. Sur iOS, un toucher pendant que la page glisse encore après `scrollUntilVisible` ne fait que l’arrêter ; sur Android, agent-device refuse comme « couvert » un bouton d’une feuille encore en mouvement. Le moteur n’attend l’arrivée d’un contrôle (`transition` : 800 ms sur iOS, 500 ms sur Android) qu’après l’action qui l’a fait venir. Ne pas l’utiliser sur un contrôle qui bouge en permanence, et ne jamais retoucher un interrupteur pour réessayer : un second toucher le remet dans son état précédent.
- L’orientation, le mode avion et la permission micro se rétablissent dans `afterEach`, avec un drapeau posé avant le changement. Un `finally` ne suffit pas : après un dépassement du délai du test, les appels à l’appareil du corps sont annulés, alors que `afterEach` dispose de son propre budget.
- Ce qu’efface la remise à zéro d’un parcours :
  - iOS : `app.clearState()` vide seulement le conteneur de données de l’app. Le trousseau (Keychain) reste, avec la session Supabase et l’empreinte d’appareil enregistrées par SecureStore. La fixture se déconnecte donc d’abord par l’interface ; `device.clearKeychain()` effacerait le trousseau de tout le Simulator et n’est pas utilisé.
  - Android : `app.clearState()` exécute `pm clear`, qui efface les données de l’app, y compris le contenu de SecureStore.
  - Le billing simulé garde son état en mémoire : il repart de zéro à chaque relance de l’app.
  - La libération d’un appareil Simlock réinitialise tout l’appareil ; un appareil nommé par `E2E_DEVICE` garde son état d’une exécution à l’autre.

## Résultats et arrêt

Conserver les rapports immuables sous `tools/e2e/.e2e/dreamer-<platform>/<RUN>/`.
Pour chaque résultat, citer la première erreur éventuelle, sa trace, le reçu,
les révisions des tests et du binaire, le backend et la commande. Une preuve
composite garde ses révisions et ses exclusions. Justifier chaque réutilisation
et rejouer les cas affectés. La sélection iOS exclut toujours le cas vocal.

Depuis e2e 0.21.3, les captures continuent après la saisie d’un secret, avec
masquage des champs sécurisés. Depuis 0.22.0 le modèle peut aussi voir cet écran.
Ces parcours ne font aucun appel modèle. Un futur parcours avec modèle et
connexion doit utiliser un compte de test jetable.

Les manifestes, mots de passe, clés, jetons de contrôle, profils locaux, logs et artefacts restent hors Git. `expo.env` ne contient que la configuration publique client ; la clé service-role et le jeton de contrôle ne doivent jamais devenir des variables `EXPO_PUBLIC_*`. Les ports sont locaux et la pile ne vise aucun compte hébergé.

Après fermeture des runners, arrêter d’abord l’API (terminal B), puis le démarreur de pile (terminal A) avec Ctrl-C. Le démarreur détruit uniquement sa propre pile jetable et retire ses manifestes/profils privés. Ne pas arrêter une pile encore nécessaire à une reprise du binaire identifié.

## Suppression du compte (ajout du 5 novembre 2026)

Le [cas de suppression](tests/dreamer-sync-account.mobile.e2e.ts) (`--tag native-account-deletion`)
couvre les comptes e-mail sur la pile locale uniquement. Ne pas utiliser un build
simulé qui pourrait cibler la production. La campagne de novembre comptait
dix cas sur Android et neuf sur iOS. La révocation du jeton Apple reste sur la
[courte liste du vrai téléphone](../../doc_web_interne/docs/tests-simulateurs.md#ce-qui-demande-encore-un-vrai-téléphone).
