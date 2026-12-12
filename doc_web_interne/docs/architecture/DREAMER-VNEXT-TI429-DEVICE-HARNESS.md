# Dreamer VNext TI-429 device harness

Retired with Maestro on 2026-10-14. This record describes the historical
measurement of the installed base app on a physical Motorola. TesterArmy
uses owned virtual targets, so its results cannot establish equivalence to
that binary. Current [authorization](../../../AGENTS.md) applies.

## Runtimes

- `release-native`: installed base Release binary `com.tanuki75.noctalia` / scheme `noctalia`, current Motorola/device when authorized elsewhere and under the inter-app device lock (Dreamer/Lucid/Meditation : un seul proprietaire a la fois). Each proof records `binary_source` (local build vs Play) plus version/signature. That is local device proof, not Store, Play install-source or purchase proof. (Anterieur au 2026-09-04 : side-by-side `com.tanuki75.noctalia.qa` / `noctalia-qa` retire.)
- `mock-native`: mock fixtures. Failed analysis, quota and Plus/guest switching live here. They do not prove the installed Release binary.
- `manual`: TalkBack, contrast, large text, reduce motion, localization, mobile and tablet formats.
- `web`: applicable web format. Outside `:local`.

## Préservation des données — huit scénarios TI-429

- Le lancement utilise uniquement `stopApp: false`. Aucun reset, effacement de
  brouillon, changement de permissions/réseau ni déconnexion.
- Immédiatement avant chaque saisie synthétique, le sous-scénario
  `ti429-ready-empty-editor.yml` exige un éditeur hydraté (contrôle de mode
  activé) et **zéro caractère brut**, espaces compris, sur le même écran.
  Brouillon présent, restauration en erreur ou preuve d'interface introuvable :
  arrêt bloquant. Ne pas effacer le brouillon pour faire passer le test.
- Le scénario kill/relaunch attend le statut de sauvegarde locale et vérifie
  son propre texte avant l'arrêt du processus. Après reprise, il conserve ce
  rêve synthétique en l'enregistrant dans le Journal.
- Les recherches/filtres existants du Journal ne sont pas modifiés. Si l'entrée
  synthétique n'est pas accessible, le scénario échoue ; ne pas ouvrir un rêve
  arbitraire. Les deux scénarios qui rouvrent une fiche depuis le Journal
  génèrent un identifiant unique dans leur en-tête, réutilisé dans toutes les
  saisies et preuves : une ancienne entrée ne peut pas valider l'exécution
  courante. Les fragments exacts de TI-413 restent inchangés.
- Guest-unlimited exige une session déjà invitée : aucune déconnexion forcée.
  L'analyse interrompue exige une identité éligible vérifiée et l'autorisation
  de session IA payante avant exécution. Le clic CTA ne prouve pas à lui seul
  le démarrage d'une analyse ; la QA doit documenter cet état.
- Les rêves synthétiques enregistrés restent présents. Ce n'est pas une QA
  sans mutation. Les captures et rapports d'échec Maestro peuvent contenir des
  données personnelles : inspection locale, pas de publication brute.

`analysis-success` reste `blocked` sans commande ; les rows voice-live TI-428 restent manuelles ou bloquées.

## Coverage

| Criterion | Runtime | Mode | Retired source / command |
| --- | --- | --- | --- |
| Write <-> Tell | release-native | automated | `release-ti429` / `maestro/release-write-tell.yml` |
| Kill / relaunch draft | release-native | automated | `release-ti429` / `maestro/release-draft-kill-relaunch.yml` |
| Short fragment | release-native | automated | matrix command / `maestro/release-short-fragments.yml` |
| Long story >600 with sentinels | release-native | automated | `release-ti429` / `maestro/release-long-fragment.yml` |
| 10k paste | manual | manual | human paste |
| Offline local | release-native | automated | matrix command / `maestro/release-offline-local.yml` |
| Auth offline + sync | release-native | automated | matrix command / `maestro/release-auth-offline-sync.yml` |
| Analysis success | release-native | blocked | `maestro/release-analysis.yml`, sans commande (bloque, voir invité réel) |
| Analysis failed | mock-native | automated | `maestro/journal-dream-cta-labels.yml` |
| Analysis interrupted | release-native | automated | `release-ti429` / `maestro/release-analysis-interrupt.yml` |
| Analysis quota | mock-native | automated | `npm run test:e2e:quotas` |
| Independent image CTA after save | release-native | automated | `release-ti429` / `maestro/release-image-independent.yml` |
| Journal list / Trends / weekly-recap / recording links | release-native | automated | `release-ti429` / `maestro/release-journal-trends-deeplinks.yml` |
| analysis-ready `${DEEP_LINK_SCHEME || "noctalia"}://journal/{id}` | release-native | blocked | no flow: no stable fixture id; needs a real device id. Base scheme is local device proof only (anterieur : QA scheme) |
| Guest / free / Plus without purchase | mock-native | automated | `npm run test:e2e:subscription-qa` |
| Notifications | release-native | automated | matrix command / `maestro/release-notification-permission.yml` |
| TalkBack, contrast, large text, reduce motion | manual | manual | human device checks |
| Localization | manual | manual | FR/EN screenshots, unproven |
| Mobile / tablet / web formats | manual or web | manual | separate screenshots, unproven |

A planned `blocked` row means the check has not been executed. It is not a pass, a fail, or Store/Linear proof.
