# Passeport QA invité connecté à la production

## Objectif

Permettre à un opérateur explicitement autorisé de tester le vrai parcours
invité Android contre la production, sans supprimer ni réinitialiser l'usage
historique de l'appareil.

Le passeport crée un sujet de quota temporaire `qa:<uuid>` signé dans le jeton
invité. Le fingerprint réel reste lié à l'appareil et continue d'être vérifié
par Play Integrity.

Les [tests de migration](../../../../scripts/verify-guest-qa-passports.mjs)
couvrent la levée des plafonds quotidiens du 28 octobre 2026. Le
[profil de test](../../../../scripts/architecture-contract.test.mjs)
affiche l’interface. Seule l’autorisation serveur accorde le droit de créer
un passeport.

## Ordre de mise en production

1. Confirmer que les migrations précédentes sont appliquées et que le reset
   local Supabase est sain.
2. Appliquer `20260722152059_add_guest_qa_passports.sql`, puis
   `20261028090000_lift_guest_qa_daily_caps.sql`.
3. Configurer `GUEST_QA_OPERATOR_USER_IDS` avec l'UUID Auth du compte opérateur.
4. Déployer l'Edge Function `api`.
5. Construire et distribuer le profil Android `ai-internal` via Google Play
   Internal Testing afin que Play Integrity retourne `PLAY_RECOGNIZED`.

## Parcours opérateur

1. Installer la version `ai-internal` depuis Google Play.
2. Se connecter avec le compte opérateur autorisé.
3. Ouvrir Paramètres, puis `Passeport invité QA`.
4. Appuyer sur `Passer en invité` et confirmer.
5. L'application vérifie qu'aucun rêve invité local non synchronisé ne risque
   d'être perdu, crée le passeport, réinitialise uniquement les compteurs locaux
   de test, se déconnecte et ouvre l'onboarding invité.
6. Pour révoquer le passeport, se reconnecter puis utiliser `Révoquer`.

## Vérifications minimales

- le troisième rêve analysé est refusé après deux analyses invitées ;
- les appels rapides restent limités ;
- le plafond de messages du chat reste appliqué ;
- les requêtes répétées avec la même clé restent idempotentes ;
- après expiration ou révocation, le fingerprint réel retrouve son état normal ;
- aucune table `qa_private` n'est exposée dans le Data API.
