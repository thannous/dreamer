# Historique de qualification Android Expo 57

Ce document conserve le protocole et les résultats de migration en versionCode 34.
Les versions, comptes, gates et blocages cités ci-dessous sont historiques.
Pour un candidat actuel, partir du [guide mobile](MOBILE_VERSIONING.md), de la
[checklist Play](android-release-checklist.md) et du [guide E2E](../../tools/e2e/CAMPAIGN.md).
Les règles actuelles d'AGENTS.md et les autorisations de la session priment sur
ce protocole ancien ; il ne justifie pas une installation ou un effacement.

Maestro a été retiré le 14 octobre 2026 : les commandes `test:e2e:*` et
`android:play-upgrade:*` citées plus bas n'existent plus. Elles restent ici comme
trace de la campagne v34. Aujourd'hui, les parcours Release tournent avec
TesterArmy sur émulateur ([guide](../../tools/e2e/README.md#android-release-evidence)),
la voix réelle suit la [checklist manuelle voix](android-release-checklist.md#checklist-manuelle-voix)
et le Test Store la [checklist manuelle RevenueCat](revenuecat-qa-workflow.md#2-revenuecat-test-store--checklist-manuelle).

La politique observée le 9 août 2026 utilisait un
`subscription:qa:release-smoke` à trois assertions : candidat installé depuis
Play, restauration du compte payant, isolation du compte gratuit. La couverture
des sept scénarios était réservée aux changements Billing ou aux campagnes QA.
La checklist actuelle décrit les gates à requalifier pour la release concernée.

## État de qualification au 12 juillet 2026

- Le backend Noctalia expose désormais `/transcribe`. Les probes
  d'authentification, de requête invalide et d'audio synthétique sont verts ;
  le fournisseur de transcription répond correctement.
- L'APK Test Store standalone en versionCode 34 est construit avec le profil
  débogable isolé exigé par RevenueCat et s'exécute sans Metro. Les gates
  mensuelle, annuelle, restore après effacement contrôlé et changement de
  compte sont toutes vérifiées sur v34. Le compte QA demandé est remis en fin
  de parcours avec l'entitlement `plus / active`.
- La gate voix réelle de bout en bout reste ouverte : l'injection audio gRPC
  fait quitter l'émulateur utilisé, et aucun téléphone physique v34 n'est
  actuellement reconnecté pour prononcer la phrase témoin.
- La preuve d'upgrade Play `33 -> 34` reste préparée mais non vérifiée. Elle est
  bloquée jusqu'à la publication du versionCode 34 sur le track Play Internal,
  puis la reconnexion du même téléphone et sa mise à jour depuis Google Play.
- L'audit des dépendances ne contient plus d'alerte haute ou critique, en
  production comme sur l'arbre complet. Les alertes modérées restantes sont
  transitives à la chaîne Expo native et ne doivent pas être « corrigées » par
  un downgrade forcé hors Expo 57.

Ces résultats intermédiaires ne constituent pas encore un GO Play : les preuves
Play v34 sur téléphone physique, l'upgrade physique et la voix réelle restent
à fermer.

## 1. Invariants de sécurité

- Le téléphone de qualification Play ne reçoit **jamais** un APK local : pas de
  `adb install`, pas de désinstallation, pas de `pm clear`.
- L'upgrade v33 vers v34 se fait uniquement avec **Mettre à jour** dans Google
  Play, sans réinstallation.
- Les achats, restaurations et changements de compte Test Store se font sur un
  émulateur dédié, jamais sur le téléphone qui porte la preuve d'upgrade.
- Aucun email, mot de passe, identifiant ADB, token d'approbation ou clé
  `service_role` ne doit être commité.
- Les tokens d'approbation d'un scénario sensible sont fournis à la commande et
  ne sont jamais enregistrés dans un fichier `.env`.
- Le harnais d'upgrade ne lit que l'identité du package et une empreinte locale
  SHA-256 du téléphone. L'`ANDROID_ID` brut n'est ni affiché ni persisté.

## 2. Comptes QA et secrets locaux

Deux identités distinctes sont nécessaires :

1. `qa-paid` : compte Google confirmé, présent sur l'émulateur Test Store ;
2. `qa-free` : compte Supabase email/mot de passe confirmé et sans entitlement.

Le restore actuel utilise Google. Un second compte email seul ne remplace donc
pas le compte Google `qa-paid`.

Ne pas déduire `qa-paid` de l'adresse qui administre le Dashboard Supabase :
ce doit être une identité **utilisateur de l'application**, connectée par Google
sur l'émulateur et dont l'entitlement Plus est vérifié. Si cette identité n'est
pas encore connue, laisser `REVENUECAT_QA_EMAIL` vide et arrêter les scénarios
d'achat/restore au preflight ; ne pas lui substituer arbitrairement le compte
administrateur.

Créer le compte gratuit depuis le bon projet Supabase :

1. ouvrir `Authentication > Users` ;
2. choisir `Add user` ;
3. utiliser une boîte QA appartenant à l'équipe ;
4. créer l'utilisateur avec confirmation automatique ;
5. vérifier ensuite une connexion email/mot de passe dans Noctalia.

La production exige la confirmation email. Ne pas créer un compte depuis le
téléphone Play v33 : l'inscription marque l'empreinte locale comme convertie et
pollue le baseline d'upgrade.

Créer localement `.env.qa.local`, déjà couvert par `.gitignore`, puis limiter ses
permissions :

```bash
chmod 600 .env.qa.local
```

Contenu attendu pour un compte payant Google :

```dotenv
REVENUECAT_QA_AUTH=google
REVENUECAT_QA_EMAIL=<email-du-compte-google-qa-paid>
REVENUECAT_QA_SWITCH_FREE_EMAIL=<email-qa-free>
REVENUECAT_QA_SWITCH_FREE_PASSWORD=<mot-de-passe-qa-free>
```

Le dépôt et ce runbook ne fournissent volontairement aucune valeur réelle. Une
fois les identités confirmées, renseigner localement l'email Google actuellement
sélectionné sur l'émulateur et les identifiants du compte gratuit Supabase.

Si le compte payant utilise exceptionnellement email/mot de passe, ajouter
`REVENUECAT_QA_PASSWORD` et mettre `REVENUECAT_QA_AUTH=email`.

Ne jamais mettre dans ce fichier :

- `SUPABASE_SERVICE_ROLE_KEY` ;
- `REVENUECAT_QA_APPROVAL` ;
- `REVENUECAT_QA_RESTORE_APPROVAL` ;
- `REVENUECAT_QA_CLEAR_STATE_APPROVAL` ;
- `REVENUECAT_QA_SWITCH_APPROVAL` ;
- `REVENUECAT_QA_PHYSICAL_DEVICE_APPROVAL`.

Charger les valeurs pour la session courante :

```bash
set -a
. ./.env.qa.local
set +a
```

## 3. Reconnexion ADB en Wi-Fi

Le port ADB Wi-Fi peut changer. Le harnais compare une empreinte stable et non
le `host:port`, qui reste seulement une information de transport.

```bash
adb mdns services
adb connect <host>:<connect-port>
adb devices -l

export ANDROID_PLAY_DEVICE='<adb-id-courant>'
npm run android:device:physical
npm run android:play-qa-device:wait -- \
  --device "$ANDROID_PLAY_DEVICE" \
  --expected-version-code 33 \
  --require-ui-ready
```

Si l'ordinateur n'est plus appairé :

```bash
adb pair <host>:<pair-port> <pair-code>
adb connect <host>:<connect-port>
```

Le téléphone doit être réveillé, déverrouillé et visible comme `device` avant
de lancer Maestro.

## 3bis. Verrou physique Dreamer / Lucid / Meditation

Un package ID distinct ne réserve pas le Motorola. Dreamer Maestro, l'install
Release locale `--install` et les `test:e2e*` Meditation prennent un verrou
atomique sur `sha256(android_id)` avant toute mutation. Le `host:port` Wi-Fi
reste informatif.

Le fichier de verrou n'est pas dans le checkout. Il vit dans un répertoire
hôte partagé, `os.tmpdir()/noctalia-android-device-locks-<uid>`, donc Dreamer,
Meditation et tous les worktrees du même compte voient le même lock. Un
override de test (`NOCTALIA_ANDROID_DEVICE_LOCK_DIR`) reste possible.

Un téléphone physique exige `--device <serial>`. Un verrou vivant ou expiré
n'est jamais volé ni supprimé tout seul. `--steal-lock` n'est autorisé que
pour un verrou stale, après diagnostic. Ne jamais lancer `adb kill-server`
ni `adb disconnect` pour "libérer" le téléphone.
Si le fichier stale disparaît pendant le steal, la reprise se fait en `wx` :
un lock vivant réapparu n'est jamais écrasé en `w`.

Ports Metro stables : Dreamer 8081, Lucid 8082, Meditation 8083. Ne pas tuer
ni `adb reverse --remove` le port d'un autre owner.

`expo-safe-runner` (`android`, `android:lucid`, `start --android`) réserve le
téléphone physique et injecte `--port` 8081/8082 selon l'owner. Le lock n'est
pas libéré au retour de `require('expo/bin/cli')` : il tient jusqu'à
`beforeExit`/`exit` et SIGINT/SIGTERM.

Chemins encore non verrouillés : `measure-android-performance`,
`android:play-upgrade`, et tout `adb`/`maestro` manuel hors ces runners.

## 4. Préparer le baseline Play v33

*Historique.* Le harnais d'upgrade Play `33 -> 34` (`android:play-upgrade:*`) a
été retiré le 14 octobre 2026 : il ne visait que cette transition, déjà livrée.

Préparation neuve, une seule fois :

```bash
export UPGRADE_SENTINEL="UPGRADE_V33_V34_$(date -u +%Y%m%d%H%M%S)"

npm run android:play-upgrade:prepare -- \
  --device "$ANDROID_PLAY_DEVICE" \
  --sentinel "$UPGRADE_SENTINEL"
```

Le scénario crée un rêve témoin, sélectionne l'affichage compact, tue et
relance l'application, puis ne sauvegarde le baseline que si les deux états
sont retrouvés.

Si une tentative s'est interrompue après la création du rêve, ne jamais relancer
une préparation neuve. Reprendre avec le token exact retrouvé dans le journal :

```bash
npm run android:play-upgrade:prepare -- \
  --device "$ANDROID_PLAY_DEVICE" \
  --resume \
  --sentinel "$UPGRADE_SENTINEL"
```

`--replace` est réservé à l'abandon explicite d'un ancien baseline ou à la
migration d'un état legacy vers le schéma avec empreinte stable :

```bash
npm run android:play-upgrade:prepare -- \
  --device "$ANDROID_PLAY_DEVICE" \
  --resume \
  --sentinel "$UPGRADE_SENTINEL" \
  --replace
```

Une réussite écrit le fichier local ignoré par Git :

`doc_web_interne/docs/android-play-upgrade-33-to-34.local.json`.

Ne pas mettre à jour le téléphone tant que ce fichier n'existe pas et que le
résumé n'affiche pas `PREPARED` avec `qualification=true`.

À ce stade, l'état doit décrire `schemaVersion=2`, la transition `33->34` et un
snapshot `before` en versionCode 33, sans snapshot `after`. Ne jamais modifier
ce JSON à la main : en cas d'interruption avant son écriture, reprendre le rêve
témoin avec `--resume`; s'il existe déjà, le préserver jusqu'à la vérification.

## 5. Vérifier l'upgrade Play v34

Attendre que le versionCode 34 soit publié sur le track Play Internal. Sur le
même téléphone, utiliser **Mettre à jour** dans Google Play, sans désinstaller.

```bash
adb connect <host>:<nouveau-connect-port>
export ANDROID_PLAY_DEVICE='<adb-id-courant>'

npm run android:play-qa-device:wait -- \
  --device "$ANDROID_PLAY_DEVICE" \
  --expected-version-code 34 \
  --require-ui-ready

npm run android:play-upgrade:verify -- \
  --device "$ANDROID_PLAY_DEVICE"
```

La preuve qualifiante exige simultanément :

- installateur `com.android.vending` ;
- même téléphone malgré un éventuel nouveau port ADB ;
- même certificat Play Signing ;
- `firstInstallTime` inchangé ;
- `lastUpdateTime` plus récent ;
- rêve témoin toujours présent ;
- préférence compacte toujours active après relance ;
- résultat `PASS` avec `qualification=true`.

Après succès, le même fichier d'état contient le snapshot `after` en
versionCode 34 et la date de vérification. Conserver ce fichier local avec les
traces Maestro jusqu'à l'enregistrement des preuves de release.

## 6. Rebuild et tests standalone

*Historique (Maestro, retiré le 14 octobre 2026).* Les parcours Release hors
ligne tournent désormais avec TesterArmy ; les parcours connectés à un vrai
compte attendent la branche Supabase de test.

Utiliser un émulateur distinct du téléphone Play :

```bash
export ANDROID_TESTSTORE_DEVICE='<emulator-id>'
```

Profil production, notamment pour les permissions réelles :

```bash
npm run android:release:local -- \
  --profile production-apk \
  --device "$ANDROID_TESTSTORE_DEVICE" \
  --install

npm run test:e2e:release:local -- \
  --device "$ANDROID_TESTSTORE_DEVICE"

# Guest explicite -> login qa-free -> analyse backend -> logout -> guest.
set -a
. ./.env.qa.local
set +a
npm run test:e2e:release:local -- \
  --device "$ANDROID_TESTSTORE_DEVICE" \
  --flow maestro/release-auth-analysis.yml

# Login qa-free -> création hors ligne -> replay de la file -> effacement local
# -> reconnexion -> récupération Supabase -> logout.
npm run test:e2e:release:local -- \
  --device "$ANDROID_TESTSTORE_DEVICE" \
  --flow maestro/release-auth-offline-sync.yml

# Gate manuelle voix réelle -> transcription -> sauvegarde -> analyse.
# Le testeur prononce exactement la phrase témoin documentée ci-dessous.
npm run test:e2e:release:voice-analysis:local -- \
  --device "$ANDROID_TESTSTORE_DEVICE"
```

La suite Release couvre le smoke à froid, la reprise après arrière-plan et mort
du processus, les permissions microphone/notifications acceptées et refusées,
ainsi que la sauvegarde hors ligne suivie du retour réseau. Le flow authentifié
`release-auth-analysis` ajoute une preuve UI réelle de connexion, analyse,
déconnexion et retour invité. `release-auth-offline-sync` crée automatiquement
un témoin unique, exige le badge de mutation en attente, attend sa disparition,
efface toute donnée locale, puis exige que ce même témoin soit rechargé depuis
Supabase. Il se termine toujours par une déconnexion.

Le flow `release-auth-voice-analysis` est une gate manuelle : après le début de
la dictée, prononcer exactement :

> Cette nuit, je marchais dans une forêt calme sous une lune brillante, puis un
> renard doré m'a guidé vers une porte bleue.

Le scénario sélectionne explicitement le français et n'autorise la sauvegarde
que si les ancres `forêt|lune` puis `renard|porte` apparaissent dans la
transcription. Il exige ensuite la carte de transcription et une interprétation
réelle, puis se déconnecte. Le minuteur du microphone seul ne constitue jamais
une preuve de reconnaissance vocale.

Sur l'émulateur Android 36.5.11 testé, l'injection audio gRPC fait quitter le
processus de l'émulateur et l'audio hôte n'est pas capturé de manière fiable.
Ne pas réessayer cette injection sur l'émulateur QA qui conserve les états de
transaction. Utiliser un téléphone v34 qualifié ou une route d'injection audio
préalablement validée ; ne pas remplacer cette gate par le flow de permissions.

Le fallback serveur `/transcribe` est déployé sur le backend Noctalia et sa
preuve runtime est verte : authentification acceptée, requête invalide rejetée
proprement et audio synthétique transcrit. L'APK versionCode 34 reconstruit
contient le client mis à jour. Cela qualifie le fallback serveur, mais pas la
gate voix réelle microphone -> transcription -> sauvegarde -> analyse. Le
fichier audio temporaire est supprimé dans le `finally` du parcours normal,
succès ou échec du fallback.

`maestro/release-analysis.yml` reste un probe invité manuel : il peut être
bloqué par un quota déjà consommé sur l'empreinte de l'émulateur. Pour la gate
reproductible, utiliser le compte `qa-free` confirmé avec quota disponible.

Profil RevenueCat Test Store :

```bash
npm run android:release:local -- \
  --profile revenuecat-teststore \
  --device "$ANDROID_TESTSTORE_DEVICE" \
  --install

npm run test:e2e:release:teststore:local -- \
  --device "$ANDROID_TESTSTORE_DEVICE"

# Readiness + vrai paywall mensuel/annuel, sans achat ni restore.
set -a
. ./.env.qa.local
set +a
npm run test:e2e:release:teststore:paywall:local -- \
  --device "$ANDROID_TESTSTORE_DEVICE"
```

Avant les scénarios payants, ajouter/sélectionner explicitement sur cet
émulateur le compte Google `qa-paid`, vérifier que Noctalia est connectée avec
la même adresse, puis exécuter les preflights. Le compte `qa-free` reste une
identité email/mot de passe distincte et ne doit pas être ajouté comme compte
Google de l'émulateur.

Le profil `revenuecat-teststore` produit un APK standalone avec bundle embarqué,
sans Metro, mais **débogable** : RevenueCat refuse volontairement une clé
`test_` dans un binaire non débogable. Ce profil QA est isolé et ne doit jamais
être publié. Les profils Play/production restent, eux, strictement non
débogables et utilisent la clé Android plateforme.

La ligne `RevenueCat Test Store` du QA Lab provient du moteur effectivement
résolu par le service d'achat, pas seulement de la variable affichée par l'UI.
Une divergence de clé ou un repli vers Google Play fait donc échouer la
readiness avant toute transaction.

Pour le snapshot actuel, l'APK Test Store versionCode 34 est construit et les
preuves qualifiantes mensuelle, annuelle, restore et changement de compte sont
enregistrées. Le parcours final remet le compte QA payant et confirme que son
entitlement reste `plus / active` après un nouveau lancement.

Le flow paywall authentifié vérifie dans la même exécution le mode
`RevenueCat Test Store`, un probe SDK réussi avec deux packages, les sélecteurs
mensuel/annuel et les commandes réelles d'achat et de restauration. Il ne tape
jamais ces deux dernières commandes et déconnecte `qa-free` à la fin. Utiliser
ce flow lorsqu'une ancienne déconnexion place l'application sur l'écran limité
« Connexion requise », où le QA Lab n'est volontairement pas rendu.

## 7. Achat, restore et changement de compte

*Historique.* Les runners gardés d'achat, de restore et de changement de compte
(Maestro) ont été retirés le 14 octobre 2026 ; suivre la
[checklist manuelle RevenueCat](revenuecat-qa-workflow.md#2-revenuecat-test-store--checklist-manuelle).

Toujours commencer par le preflight non destructif.

Avant toute approbation, ouvrir `Settings > Subscription QA Lab` sur l'APK
Test Store avec le compte Google déjà sélectionné :

1. vérifier le mode `RevenueCat Test Store` ;
2. lancer le probe SDK et exiger deux packages ;
3. lancer `Refresh` et noter `free / inactive` avant achat ou `plus / active`
   pour un compte déjà entitulé ;
4. si le compte est `free / inactive`, ouvrir le paywall et vérifier les offres
   mensuelle/annuelle ainsi que les boutons achat/restore, sans les toucher.

La présence du bon compte Google ne prouve pas à elle seule l'entitlement. Le
refresh RevenueCat est la source de vérité applicative ; conserver le compte
connecté entre ce contrôle et le preflight transactionnel.

### Achat mensuel

```bash
npm run test:e2e:subscription-teststore:purchase:preflight -- \
  --plan monthly \
  --device "$ANDROID_TESTSTORE_DEVICE"

REVENUECAT_QA_APPROVAL=I_APPROVE_TEST_STORE_PURCHASE \
npm run test:e2e:subscription-teststore:purchase -- \
  --plan monthly \
  --device "$ANDROID_TESTSTORE_DEVICE"
```

Rejouer la même séquence avec `--plan annual` pour la preuve annuelle.

### Restore Google

Le restore efface l'état applicatif de l'émulateur. Vérifier que le compte
Google `qa-paid` est disponible avant d'approuver :

```bash
npm run test:e2e:subscription-teststore:restore:preflight -- \
  --device "$ANDROID_TESTSTORE_DEVICE"

REVENUECAT_QA_RESTORE_APPROVAL=I_APPROVE_TEST_STORE_RESTORE \
REVENUECAT_QA_CLEAR_STATE_APPROVAL=I_APPROVE_CLEAR_NOCTALIA_APP_STATE \
npm run test:e2e:subscription-teststore:restore -- \
  --device "$ANDROID_TESTSTORE_DEVICE"
```

Ne jamais utiliser l'approbation physique sur le téléphone d'upgrade Play.

### Switch paid vers free

L'application doit être connectée comme `qa-paid` Plus avant le preflight :

```bash
npm run test:e2e:subscription-teststore:account-switch:preflight -- \
  --device "$ANDROID_TESTSTORE_DEVICE"

REVENUECAT_QA_SWITCH_APPROVAL=I_APPROVE_ACCOUNT_SWITCH_TEST \
npm run test:e2e:subscription-teststore:account-switch -- \
  --device "$ANDROID_TESTSTORE_DEVICE"
```

Le résultat attendu est un second compte explicitement `free` et `inactive`,
sans fuite de l'entitlement du compte payant.

## 8. Preuves locales

Chemins ignorés par Git :

- upgrade : `doc_web_interne/docs/android-play-upgrade-33-to-34.local.json` ;
- RevenueCat : `doc_web_interne/docs/revenuecat-qa-evidence.local.json` ;
- voix Release : `doc_web_interne/docs/android-voice-analysis-evidence.local.json` ;
- traces Maestro : `maestro-results/android/`.

Le reçu voix est écrit atomiquement uniquement après la réussite complète de
`release-auth-voice-analysis`. Il est lié au package, au versionCode, au
versionName et au SHA-256 du flow, sans identifiant ADB ni identité utilisateur.
Le runner supprime le reçu précédent dès qu'une nouvelle tentative commence :
une tentative échouée ne peut donc jamais réutiliser une ancienne preuve verte.

Exemple d'enregistrement d'une preuve :

```bash
npm run subscription:qa:evidence -- \
  --gate test_store_monthly \
  --tester qa-paid \
  --app-user-id "$REVENUECAT_APP_USER_ID" \
  --version-code 34 \
  --evidence "Test Store monthly purchase completed; plus / active; refresh completed"
```

Ne jamais inscrire l'email ou le mot de passe du testeur dans le texte de
preuve.

Pour toute la suite `release-teststore`, le runner expurge les emails de
stdout/stderr et des artefacts texte, y compris lorsqu'aucune identité n'a été
fournie explicitement au flow. Il nettoie le répertoire avant le lancement,
recommence dans un `finally` après chaque tentative et supprime toutes les
captures, car un masquage fiable des pixels n'est pas garanti. Les valeurs
transmises avec `-e` restent brièvement présentes dans les arguments du
processus Maestro : exécuter ces flows uniquement sur un poste QA de confiance.
Le rapport `subscription:qa:report` conserve les preuves brutes uniquement dans
le fichier local ignoré et masque dans sa sortie les testeurs, app user IDs,
build IDs, identifiants d'appareil et adresses réseau.

## 9. Gates GO / NO-GO

```bash
npm run subscription:qa:verify-local
npm run subscription:qa:report
npm run android:gates:prebuild
npx expo install --check
npx expo-doctor
npm run typecheck:app
npm run typecheck:tests
npm run lint
npm run test:fast
npm audit --omit=dev --audit-level=high
npm audit --audit-level=high
```

Après upload Internal Testing, installation du candidat exact et enregistrement des preuves
`restore_after_reinstall` et `account_switch`:

```bash
npm run subscription:qa:release-smoke -- \
  --device "$ANDROID_PLAY_DEVICE" \
  --version-code <versionCode-candidat>
npm run android:gates:strict
```

Le smoke produit un seul `PASS` ou `BLOCKED`. Utiliser `npm run subscription:qa:full-gate`
uniquement si le catalogue/forfait Play, le paywall ou l'achat, la clé/SDK RevenueCat ou le
webhook/cycle de vie ont changé, ainsi que lors des campagnes QA complètes.

Les deux audits doivent rester à zéro alerte haute/critique. Ne jamais utiliser
`npm audit fix --force` sur cette migration : il peut proposer un downgrade
incompatible avec Expo 57. Le rendu Markdown utilise un moteur corrigé, désactive
explicitement la linkification floue et la typographie intelligente, puis passe
en texte brut au-delà de la limite de sécurité. L'override build de `tmp` doit
rester couvert par `npm run build:web`, Workbox compris.

Sur les PR, `test:fast` publie sa durée et la compare au dernier artefact réussi
de `master`. Une régression supérieure à 20 % ou une baseline absente bloque la
PR. Seul un push sur `master` peut amorcer explicitement une nouvelle baseline ;
les artefacts sont conservés 90 jours.

Le job `edge-functions` exécute également `deno check --frozen` et l'ensemble
des tests de `supabase/functions/api` avec Deno 2.7. Un lockfile incohérent ou
une régression du proxy de transcription bloque donc la PR avant une release.

Pour une qualification de release, le workflow EAS
`.eas/workflows/android-release-qualification.yml` est déclenchable manuellement
seulement (`workflow_dispatch`, `eas workflow:run <fichier> --ref vX.Y.Z -F release_tag=vX.Y.Z`) : un tag `v*` ne le lance plus,
l'entrée `release_tag` est obligatoire et `scripts/check-android-release-ref.js` échoue si elle manque ou ne vaut pas `v` + la version de `app.json`.
Sans `--ref`, la CLI EAS envoie le dossier local : `release_tag` prouverait seulement la version de ce `app.json`, pas que la source est l'étiquette ;
lancer donc toujours avec `--ref vX.Y.Z`. Si EAS fournit une ref au job (`github.ref_type` / `github.ref_name`), le script exige que ce soit
l'étiquette `release_tag` et échoue sur une branche ou une autre étiquette ; une ref vide (contexte documenté pour `eas workflow:run`) n'est pas bloquante,
et un build EAS demande le feu vert explicite du propriétaire. Il construit le profil Android `production-apk`, puis passe
le `build_id` au job Maestro qui exécute `maestro/release-smoke.yml` sur un Pixel
6 Play Store API 35. Le smoke ne démarre pas Metro et le job ne poursuit pas si
le build échoue. Le workflow doit être publié dans le dépôt et le projet EAS lié
à GitHub avant de devenir une preuve distante.

Le GO Play exige :

- le candidat exact installé depuis Google Play sur un téléphone physique ;
- restauration Google du compte payant et switch paid vers free validés sur ce candidat ;
- Google Sign-In, Billing et Play Integrity valides ;
- achat mensuel/annuel et convergence RevenueCat/backend revalidés si le périmètre Billing a changé ;
- voix réelle vers transcription, sauvegarde et analyse validée ;
- fonction Edge `api` déployée et fallback `/transcribe` vérifié avec un APK
  reconstruit ;
- permissions production et readiness Test Store vertes ;
- toutes les gates ci-dessus avec un code de sortie 0.

Sinon, verdict **NO-GO** avec la gate exacte et le chemin de preuve manquant.

État historique du 12 juillet 2026 : **NO-GO v34**. Ce verdict ne décrit pas le
candidat courant; seul le release smoke exécuté avec le `versionCode` actuel fait foi.

## 10. Dépannage rapide

- Baseline absent après un échec : retrouver le rêve exact et utiliser
  `--resume`; ne pas consommer un nouveau quota invité.
- Port ADB différent : reconnecter le téléphone et passer le nouvel identifiant
  à `verify`; l'empreinte stable décide s'il s'agit du même appareil.
- `Selected ADB transport does not belong...` : mauvais appareil ou utilisateur
  Android ; ne pas contourner la vérification.
- `STALE` dans le rapport RevenueCat : rafraîchir le snapshot Store avant la
  release, sans transformer `STALE` en preuve de succès.
- Analyse distante non déterministe : utiliser un compte QA confirmé avec quota
  disponible et conserver séparément les erreurs backend des échecs UI.
- Compte email non confirmé : le recréer/confirmer depuis le Dashboard Supabase
  du bon projet ; ne jamais modifier directement `auth.users`.
- Dialogue Google Password Manager : le subflow QA gère `Never` et `Not now`.
  Une saisie IME ponctuellement rejetée est retentée une seule fois ; si la
  seconde tentative échoue, vérifier les identifiants localement et arrêter le
  test au lieu de multiplier les connexions.
