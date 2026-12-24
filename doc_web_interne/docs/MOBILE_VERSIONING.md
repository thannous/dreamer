# Versions mobiles

## Préparer une release

Sur une branche issue du dernier `origin/master`, lire le plan avant de préparer
la version. Choisir `noctalia`, `lucid`, `meditation` ou `all`.

```bash
npm run release:plan -- --app noctalia
npm run release:prepare -- --app noctalia
```

Le contrôle de publication compare le candidat au reçu du Store. Le [contrat
exécutable](../../scripts/lib/mobile-publication.test.cjs) donne les champs du JSON
local `{ candidate, receipt }` et les cas qui figent le numéro.

```sh
npm run release:published -- --app noctalia --ref <SHA-du-build> --evidence <fichier-JSON> --dry-run
```

Vérifier la provenance du reçu auprès du Store. Retirer `--dry-run` pour enregistrer
le commit de référence dans le dépôt. Conserver ce commit dans l’historique
fusionné. La commande historique sans fichier reste une déclaration manuelle.

## Tester le candidat sur simulateurs

Avant les builds Store, lancer sur le Mac mini `mise exec -- npm run release:simulators -- --ref <commit préparé>` : builds Release pour le simulateur iPhone et l'émulateur Android, parcours natifs TesterArmy et rapport dans `outputs/release-simulators/` (`--suites all` si la configuration de build ou le serveur a changé). Le vrai téléphone ne sert ensuite qu'à la courte liste de [tests sur simulateurs](tests-simulateurs.md#ce-qui-demande-encore-un-vrai-téléphone) (App Attest, achat réel, installation depuis TestFlight ou Google Play, micro, fluidité). La commande ne lance ni build EAS ni envoi.

## Construire la release préparée

Le build EAS nécessite une autorisation distincte. Installer aussi les dépendances
de Méditation dans son dossier pour construire cette application.

```bash
npm ci
npm run release:check -- --app noctalia
npm run release:build -- --app noctalia --platform android
# ou --platform ios ; ou --app lucid / --app meditation
```

## Envoyer en test interne

Choisir le build EAS exact. Pour inspecter la cible avant tout envoi, utiliser
l’une de ces commandes.

```bash
node scripts/mobile-release.js submit-internal --app noctalia --platform ios --id <ID_BUILD_IOS> --dry-run
node scripts/mobile-release.js submit-internal --app noctalia --platform android --id <ID_BUILD_ANDROID> --dry-run
# Retirer --dry-run pour effectuer l'envoi après vérification.
```

Pour Méditation, remplacer `noctalia` par `meditation`, sur Android seulement :
son projet EAS n'a pas encore d'application App Store. Son profil crée une release
en brouillon sur la piste interne, car Google Play refuse toute autre valeur tant que
l'application n'a jamais été publiée. La fiche doit déjà exister dans Play Console ;
le brouillon s'y déploie à la main. Retirer `releaseStatus` de
[son `eas.json`](../../apps/meditation/eas.json) après la première publication.

Après l'envoi iOS, vérifier l'upload dans **App Store Connect → TestFlight → Build Uploads**, puis le traitement du build et son accès dans le groupe interne. Une commande EAS Submit `ERRORED` sans détail n'établit pas à elle seule si Apple a reçu le fichier : lire le statut Apple avant toute nouvelle tentative. Après l'envoi Android, vérifier la release sur le track **Test interne** de Google Play. `FINISHED` côté EAS atteste l'envoi, pas l'installation ni la validation sur appareil.

La configuration Expo résolue est un contrôle avant compilation. Avant un nouvel envoi iOS après un changement natif ou de plugin, vérifier aussi l'`Info.plist` de l'IPA produit. Une IPA qui lie HealthKit, aujourd'hui seulement Lucid, doit porter deux textes non vides, `NSHealthShareUsageDescription` et `NSHealthUpdateUsageDescription`. Depuis que `react-native.config.js` retire HealthKit et Nitro du build iOS de Dreamer, l'IPA Dreamer ne lie plus HealthKit et ne porte plus ces clés ; `otool -L` sur son binaire ne doit plus lister `HealthKit.framework`. La build 3.4.4 (10) a passé ce contrôle et le traitement TestFlight ; une future IPA doit être requalifiée.

## Choisir le chemin d'une correction

Avant de refaire un build, classer le changement :

| Changement | Livraison |
| --- | --- |
| Texte ou consignes côté serveur | Déploiement de la fonction Supabase, sans build. |
| Code JavaScript de l'app (texte, mise en page, logique) dont le fingerprint natif n'a pas changé | Mise à jour à distance sur les builds installés (`mobile-release.js update`). |
| Code natif, permissions, dépendance native, plugin, configuration de build, ou un script de `package.json` | Nouveau build (`release:build`). |
| Plusieurs retouches pendant une phase de test | Les regrouper et faire un seul build avant la soumission. |

Le 18 novembre 2026, deux builds de store (4.0.0 iOS 26, Android 90) ont été refaits pour une correction de guillemets alors que le fingerprint des builds 25 et 89 était identique : une mise à jour à distance suffisait.

## Publier une mise à jour à distance

Les builds Noctalia de profil `production` écoutent le canal EAS Update `production` (`updates.url` dans `app.json`, `runtimeVersion.policy: fingerprint`). Une mise à jour publiée sur ce canal remplace le JavaScript de **tous** les builds installés qui ont le même fingerprint : c'est une publication, au même titre qu'un déploiement, et elle demande la même autorisation explicite.

```bash
node scripts/mobile-release.js update --app noctalia --platform ios --id <ID_BUILD_IOS_INSTALLÉ> --message "Ce que la mise à jour change" --dry-run
node scripts/mobile-release.js update --app noctalia --platform android --id <ID_BUILD_ANDROID_INSTALLÉ> --message "Ce que la mise à jour change" --dry-run
# Retirer --dry-run pour publier après vérification.
```

La commande n'a volontairement pas de script `npm run` : `@expo/fingerprint` hache les `scripts` de `package.json`, si bien qu'ajouter ou modifier un script change l'empreinte et coupe les builds installés des mises à jour (constaté sur cette commande le 18 novembre 2026).

Valider une première mise à jour sur un appareil de test. L’installation peut
demander deux ouvertures. Un retour arrière demande une décision distincte.

## Risques de distribution interne constatés le 24 septembre 2026

Les builds Android 70, 71, 73 et 77 ont échoué dans `CONFIGURE_EXPO_UPDATES` : le fingerprint local incluait des chemins de modules hors du checkout (`../../../Users/tanuki/Documents/dreamer/node_modules/...`), alors que le builder EAS utilisait `node_modules/...`. Un build lancé depuis des dépendances liées à un autre dossier peut donc consommer un numéro EAS et échouer avant la compilation. Les builds récents issus d'un checkout isolé ont réussi, mais ce résultat ne protège pas les futurs checkouts.

Le build iOS 3.4.4 (9) a compilé ; trois transferts ont ensuite été rejetés par Apple (90683) car l'`Info.plist` final ne déclarait pas les deux descriptions HealthKit. Un EAS Submit `ERRORED` sans message peut correspondre à un transfert effectivement reçu puis rejeté par Apple. Une autre tentative avec `--what-to-test` a été refusée avant transfert, car le compte Expo Starter ne permettait pas ce paramètre. Les parcours E2E de l'application ne vérifient ni le fingerprint de la machine qui lance EAS, ni le contenu de l'IPA accepté par App Store Connect, ni la sélection du track Play : ces contrôles doivent précéder le build ou accompagner l'envoi.

## Codes techniques et builds locaux

Les champs locaux `android.versionCode` servent de miroirs/bootstrap pour les builds de développement. Le miroir local Noctalia a été initialement aligné sur **68** le 17 septembre 2026. Les builds distants ultérieurs ont fait évoluer ce compteur ; lire le code attribué à chaque build EAS avant un envoi au Store, sans déduire le prochain code du miroir local. EAS est l'autorité pour la distribution, pas ce miroir local. Le profil historique `release` (AAB) incrémente lui aussi le compteur ; le wrapper utilise les profils production.

Méditation passe de la source locale à la source distante, avec incrémentation sur `production`. Au moment de la migration, son compteur Android distant n'était pas initialisé (`build:version:get` renvoyait `{}`). Son code local **3** sert de valeur initiale ; vérifier le code attribué au premier build avant soumission. Aucune valeur de Store Méditation n'a été inventée ou déduite de Noctalia.

## Point de départ

- Noctalia `3.1.0` : snapshot du build EAS 68, `285f4363-10bf-4b2b-8833-54a028f9b2dd`, commit `e9c8d647c601b05e5b68e31c2ac8db8c22bdab9a`. Cette branche n'est pas un ancêtre direct de master : le plan compare les contenus des snapshots et examine les commits ajoutés, sans supposer une filiation. Si nécessaire, récupérer ce commit depuis origin avant de calculer le plan.
- Lucid `1.0.0` et Méditation `0.1.0` : adoption du snapshot `bc4911f711ac0dccc3e7f9247434bb6e6fb9470b`. Ce n'est pas une affirmation de publication antérieure. Les changements antérieurs à cette adoption ne sont pas reclassifiés.
- Sur le snapshot Expo fusionné, Noctalia propose **3.2.0**, car des fonctionnalités ont été ajoutées depuis le build 68. Le mécanisme ne change pas cette version tant que `release:prepare` n'est pas exécuté.

Références : [versions EAS](https://docs.expo.dev/build-reference/app-versions/), [hooks EAS](https://docs.expo.dev/build-reference/npm-hooks/), [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).
