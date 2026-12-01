# Mettre à jour TesterArmy et adopter e2e Core dans Noctalia

**Proposition du 1er décembre 2026**, sur `13f364d0f` (`master`).

Passer le runner TesterArmy à `0.26.0`, puis piloter un diagnostic des réglages Dreamer en script
autonome sur Chromium, émulateur Android et simulateur iOS. Noctalia épingle déjà `@e2e-dev/core`
en `0.25.0` pour les moteurs. L’usage présenté dans l’annonce du 1er décembre consiste à appeler
directement `launch()`, `host.newSession()` et, à la demande, `createAgent()`. Les parcours qui
qualifient une PR ou une release passent par `run.mjs` et ses contrôles de preuve.
[Annonce e2e Core](https://e2e.com/blog/agentic-browser-and-mobile-automation-with-e2e-core) ·
[Guide Core au tag 0.26.0](https://github.com/e2e-inc/e2e/blob/e2e%400.26.0/docs/core.mdx)

## 1. Mettre à jour le runner et qualifier la compatibilité

| Dépendance dans `tools/e2e` | Sur `master` | Candidat |
| --- | --- | --- |
| `e2e` et `@e2e-dev/core` | `0.25.0` | `0.26.0` |
| `@e2e-dev/web` | `0.17.0` | `0.17.1` |
| `@e2e-dev/mobile` | `0.12.9` | `0.13.0` |
| `agent-device` | `0.21.42` | `0.21.44` |
| `playwright` et `playwright-core` du moteur web | `1.65.1` | `1.65.1` |
| `@e2e-dev/decision`, `ai`, `@ai-sdk/openai` | `0.3.4`, `7.0.185`, `4.0.126` | Mêmes versions pour le pilote |

Appliquer les pins exacts dans le package et le lockfile isolés sous Node `26.13.1`. Le manifeste
de `mobile@0.13.0` fixe `agent-device` à `0.21.44`. Donner la même version au pin direct que
l’override npm transmet au moteur. Vérifier l’arbre résolu, en particulier la version de Core
effectivement chargée par le runner et les deux moteurs, puis ajouter Core à `SDK_PINS` pour que
`inspectInstalledSdk()` contrôle et consigne aussi cette version. Mettre le README et
`SDK-NOTES.md` au niveau du manifeste, y compris les pins du modèle déjà présents.
[Manifeste Noctalia](../tools/e2e/package.json) · [Guide TesterArmy](../tools/e2e/README.md#upgrading-the-sdk) ·
[Manifeste mobile amont](https://github.com/e2e-inc/e2e/blob/e2e%400.26.0/packages/mobile/package.json) ·
[Manifeste web amont](https://github.com/e2e-inc/e2e/blob/e2e%400.26.0/packages/web/package.json)

```sh
mise exec -- npm --prefix tools/e2e install --package-lock-only --save-dev --save-exact \
  e2e@0.26.0 @e2e-dev/core@0.26.0 @e2e-dev/web@0.17.1 @e2e-dev/mobile@0.13.0 agent-device@0.21.44
mise exec -- npm run test:testerarmy:setup
mise exec -- npm --prefix tools/e2e ls e2e @e2e-dev/core @e2e-dev/web @e2e-dev/mobile agent-device playwright-core
```

### Corriger les parcours touchés avant de comparer les résultats

- **Matchers négatifs du SDK.** En `0.26.0`, `.not` réussit à la première lecture qui satisfait
  l’assertion. Repérer dans les matchers de TesterArmy les attentes qui dépendaient de l’ancienne
  seconde de stabilité. Après le refus du consentement iOS, par exemple, attendre un état
  observable qui atteste la fin de la fermeture avant d’interagir avec Capture, puis vérifier que
  le mode Texte s’ouvre et que le brouillon est intact. Un test d’absence peut suivre cet état
  positif. [Notes e2e 0.26.0](https://github.com/e2e-inc/e2e/releases/tag/e2e%400.26.0) ·
  [Parcours natif Dreamer](../tools/e2e/tests/dreamer.mobile.e2e.ts)
- **Locators natifs.** Quand un élément affiche son propre texte, `getByText()` cherche ce texte,
  même si son nom accessible diffère. Réserver `getByLabel()` ou `getByRole()` aux contrôles ciblés
  par leur nom accessible et garder `getByText()` pour une attente sur le contenu affiché. Valider
  aussi les liens React Native côté Android et les rôles d’onglet côté iOS après fermeture d’une
  feuille système si le parcours les exerce.
  [Notes du moteur mobile 0.13.0](https://github.com/e2e-inc/e2e/releases/tag/%40e2e-dev%2Fmobile%400.13.0)
- **Collecte et preuves.** Comparer les tests sélectionnés avant et après par fichier, titre, tags
  et cible. Vérifier le chargement des configs spécialisées, les fixtures typées, `report-1`, les
  traces et `end.json` sur un succès et sur un échec provoqué d’une assertion. Vérifier que seul un
  rapport SDK accepté produit `qualification.json` et que `end.json` intègre le verdict du nettoyage.
  Pour Android et iOS, vérifier la fermeture effective de la session native et la restitution de
  sa réservation, y compris sur échec. Conserver les rapports
  `0.25.0` associés à leur exécution d’origine. [Vérification des rapports](../tools/e2e/qualification.mjs) ·
  [Comportement en cas d’échec](../tools/e2e/GUARD-FAILURE-MODEL.md)

### Adopter les API du runner sur des parcours existants

| API | Premier usage et résultat attendu |
| --- | --- |
| `browser.waitForRequest()` | Dans Lucid, armer avant « Réessayer » l’attente de la requête GET du son, filtrée sur l’URL exacte. Le routage répond toujours avec le fichier local. Vérifier que le son repart et que le contrôle affiche « Mettre l’ambiance en pause ». [Parcours Lucid](../tools/e2e/tests/lucid.ambience.web.e2e.ts) |
| `locator.scrollTo('bottom')` | Dans le parcours natif Dreamer, cibler `quick-settings.drawer` pour atteindre « Tous les paramètres ». Vérifier que l’action ouvre `screen.settings` et que le contrôle de fermeture par l’arrière-plan est toujours exercé sur iOS et Android. [Parcours Dreamer](../tools/e2e/tests/dreamer.mobile.e2e.ts) |
| MCP `observe` et `run_code` | Depuis `agent-device:mcp`, ouvrir une session et appeler `observe` pour lire l’écran. Reprendre la ligne produite par une action MCP et essayer une assertion de destination dans `run_code`. Fermer la session avant de lancer le parcours via `run.mjs`. [Lanceur MCP](../tools/e2e/README.md#agent-device-inspection-and-live-exploration) |

`browser.clock` pourra accélérer un test de minuteur piloté par l’horloge de la page. Réserver
`device.lock()` et `device.unlock()` à un essai de reprise Meditation sur appareils QA compatibles.
Évaluer `services` avec une dépendance locale jetable dont le lanceur peut vérifier l’arrêt.
`e2e merge-reports` devient pertinent si une campagne doit fusionner des shards tout en conservant
l’identité des résultats et des artefacts vérifiés par Noctalia. ACP, Electron et les appareils
hébergés sont hors du premier pilote.
[Notes du moteur web 0.17.1](https://github.com/e2e-inc/e2e/releases/tag/%40e2e-dev%2Fweb%400.17.1) ·
[Notes du moteur mobile 0.13.0](https://github.com/e2e-inc/e2e/releases/tag/%40e2e-dev%2Fmobile%400.13.0) ·
[Notes e2e 0.26.0](https://github.com/e2e-inc/e2e/releases/tag/e2e%400.26.0)

## 2. Piloter un diagnostic autonome avec e2e Core

Ajouter sous `tools/e2e/manual/` un script à la demande, avec la commande proposée
`mise exec -- npm --prefix tools/e2e run diagnostic:settings -- <web|android|ios>`. Le scénario part d’une
session invitée synthétique et rejoint **Paramètres → Rituels** dans Dreamer. Il enregistre la
capture de cette section et les états de deux contrôles, `reminderEnabled` et `weeklyRecapEnabled`,
en lecture seule. Livrer le script avec son mode d’emploi et l’inclure dans le typecheck existant.
[Écran Rituels](../apps/dreamer/features/settings/SettingsFieldGroup.tsx)

1. **Mode déterministe par défaut.** Ouvrir un hôte avec `launch(web())` ou `launch(mobile())` et les
   imports `/engine`. Créer une session, reprendre l’entrée mock existante, attendre la section et
   lire les deux états via `isChecked()` sur `settings-notifications-reminder-toggle` et
   `settings-notifications-weekly-recap-toggle`. Un état illisible donne une erreur explicite.
   Utiliser un `artifactsDir` propre au passage pour conserver la capture. Fermer la session puis
   l’hôte en succès, en erreur et sur interruption.
2. **Navigation avec `--agent`.** Donner à `createAgent()` un seul but, rejoindre les réglages
   de rappels à partir de Capture. Réutiliser la session ChatGPT de QA et les limites de l’agent
   existant. Confirmer l’arrivée par `locator.waitFor()` sur `settings-section-notifications`
   avant de fermer la session, pour que le cache puisse enregistrer l’action. Conserver la capture
   et les lectures exactes dans les deux modes.
   [Guide des personas](../tools/e2e/README.md#feature-personas-opt-in-pilot)
3. **Rejouer et mesurer.** Utiliser un `cacheKey` stable par scénario, un répertoire local ignoré
   et des enregistrements isolés par moteur, plateforme, langue et version du parcours. Mesurer
   un passage à froid avec appels au modèle, puis un passage à chaud indépendant dont `ActResult`
   atteste le replay et `modelCalls === 0`. Avec `--replay-only`, bloquer tout appel fournisseur,
   y compris en l’absence d’enregistrement. Consigner le temps et les appels de la navigation.
4. **Extraction structurée avec `--extract`.** Appeler `agent.extract()` sur la section visible avec un
   schéma Zod strict pour les deux booléens. Comparer les deux valeurs aux lectures exactes de la
   même session et signaler un écart comme une erreur du diagnostic. Épingler `zod` dans `tools/e2e`
   si le pilote importe le paquet directement. L’extraction appelle le modèle, même après une
   navigation rejouée. Mesurer ce mode séparément.
   [Référence de l’agent](https://github.com/e2e-inc/e2e/blob/e2e%400.26.0/docs/reference/agent.mdx) ·
   [Guide Core au tag 0.26.0](https://github.com/e2e-inc/e2e/blob/e2e%400.26.0/docs/core.mdx)

Limiter l’entrée web au serveur mock lancé par Noctalia et installer la garde réseau avant la
première navigation. Sur mobile, réutiliser les contrôles d’entrée natifs, le verrou de l’appareil
et la vérification d’une Release locale `mock-persistent` par `release.json`. Fixer explicitement
l’émulateur ou le simulateur et exécuter Core sous le verrou du lanceur. Le compte ChatGPT de QA
reçoit uniquement l’interface et les données de test synthétiques. Le cache et les fichiers de
diagnostic restent en local. [Garde réseau web](../tools/e2e/web-fixtures.ts) ·
[Matrice native](../tools/e2e/NATIVE-MATRIX.md)

Émettre un reçu de diagnostic local avec le commit, les versions, la plateforme, le profil, le
mode, le chemin de la capture, les deux états lus, la durée de la navigation, le nombre d’appels
pour `act` et le résultat de la fermeture. Le reçu indique si l’extraction a été demandée et une
erreur éventuelle par son code. Les rapports du runner sont la source du verdict de qualification.
[Contrat de preuve](../tools/e2e/CAMPAIGN.md#evidence-boundaries)

## Validation et décision d’adoption

Relever les résultats du runner sur `0.25.0`, puis reprendre les mêmes profils, appareils, langues
et sélections sur le candidat. Un écart de produit se traite à partir du contrat actuel. Un écart
SDK se traite dans les locators, les attentes ou le lanceur, avec une assertion de résultat au
moins aussi précise et la preuve de l’échec initial conservée.

| Périmètre | Critère d’acceptation |
| --- | --- |
| Installation et collecte | `test:testerarmy:setup`, `test:testerarmy:browsers`, `test:testerarmy:typecheck`, `test:testerarmy:guards` et `test:testerarmy:doctor` sous le Node épinglé. Les configs se chargent et la sélection conserve la couverture de référence. |
| Chromium | Smoke Dreamer, Lucid sur la reprise audio, Meditation sur la lecture ou la reprise, et un parcours du site généré. Exécuter un parcours du backend local jetable via son lanceur, avec les assertions et les preuves existantes. Pour les vérifications déterministes, les rapports indiquent zéro appel au modèle. |
| Android et iOS | Releases locales identifiées, onboarding/Capture et tiroir Dreamer sur les deux plateformes. Exécuter les chemins concernés par les locators migrés dans Lucid et Meditation, avec leur profil dédié, et vérifier la fermeture des sessions. Forcer `E2E_SIMLOCK_PHYSICAL=never` sur le pilote Android. |
| Agent et Core | Un persona existant du runner affiche `chatgpt.responses`, des appels réels et ses assertions exactes. Le diagnostic déterministe passe sur les trois cibles. Sur le Web puis sur un simulateur, le pilote agent produit la capture, démontre le replay à zéro appel pour `act` et concorde avec les deux valeurs extraites lors d’un passage dédié. Un serveur ou une cible absente et un replay manquant donnent chacun un résultat explicite. |
| Livraison | Les contrôles applicables et `verify:pr` passent sur le commit candidat avant push. Le rapport du pilote note les commandes, les cibles, les chemins des preuves et les scénarios éventuellement bloqués. |

Pour les exemples ci-dessous, partir de la racine et exporter les chemins des reçus locaux dans
`IOS_RELEASE_RECEIPT` et `ANDROID_RELEASE_RECEIPT`.
[Commandes de campagne](../tools/e2e/CAMPAIGN.md#focused-commands) ·
[Préconditions des simulateurs](../doc_web_interne/docs/tests-simulateurs.md)

```sh
mise exec -- npm run test:testerarmy -- list --tag smoke
mise exec -- npm run test:testerarmy -- run --tag smoke
mise exec -- npm run test:testerarmy:lucid -- run --grep 'recovers a blocked ambience'
E2E_RELEASE_RECEIPT="$IOS_RELEASE_RECEIPT" \
  mise exec -- npm run test:testerarmy:mobile -- dreamer ios run --grep 'onboarding reaches capture|drawer layout'
E2E_SIMLOCK_PHYSICAL=never E2E_RELEASE_RECEIPT="$ANDROID_RELEASE_RECEIPT" \
  mise exec -- npm run test:testerarmy:mobile -- dreamer android run --grep 'onboarding reaches capture|drawer layout'
```

Livrer la compatibilité du runner et le diagnostic dans deux changements réversibles. Si la
compatibilité échoue, restaurer ensemble le manifeste, le lockfile et les adaptations du runner,
puis relancer le parcours touché sur `0.25.0`. Si le diagnostic bloque, le runner peut avancer sur
ses propres preuves. Les résultats restent attachés aux versions et aux plateformes réellement
exercées.
