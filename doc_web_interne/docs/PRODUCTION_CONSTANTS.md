# Noctalia – Check-list des constantes / secrets (prod)

Dernière revue locale: 2026-05-04.

> **État store (18 août 2026)** : Production Play live = `3.1.0` versionCode
> **54**. Voir `noctalia-3.1.0-google-play-patch-notes.md`. Cette checklist
> du 4 mai reste un inventaire de secrets, pas le statut de publication.

Statut historique au 4 mai 2026: **incomplet pour publication store**. Les valeurs cochées ci-dessous
sont identifiées dans le projet local ou déjà documentées. Les cases non cochées
restent bloquantes pour un build production fiable, sauf waiver explicite.

- [x] `EXPO_PUBLIC_SUPABASE_URL`  
  - Pourquoi : URL Supabase pour auth et sync des rêves.  
  - Où récupérer : Supabase Dashboard → Settings → API → Project URL.  
  - Valeur prod : `https://usuyppgsmmowzizhaoqj.supabase.co`.  
  - Où placer : secrets EAS (`eas secret:create --scope-project --name EXPO_PUBLIC_SUPABASE_URL --value https://usuyppgsmmowzizhaoqj.supabase.co`).
- [x] `EXPO_PUBLIC_SUPABASE_ANON_KEY`  
  - Pourquoi : clé publique Supabase pour les appels client.  
  - Où récupérer : Supabase Dashboard → Settings → API → anon public.  
  - Valeur prod : `sb_publishable_MpacCRXT8NJRcx6q_ww_pw_L_TQWi3n`.  
  - Où placer : secret EAS `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
- [x] `SUPABASE_PROJECT_REF`  
  - Pourquoi : référence du projet Supabase (utile pour outils/script).  
  - Où récupérer : Supabase Dashboard → Settings → API → Project reference.  
  - Valeur prod : `usuyppgsmmowzizhaoqj`.  
  - Où placer : secret EAS `SUPABASE_PROJECT_REF` (si utilisé par les scripts/CI).
- [x] `EXPO_PUBLIC_API_URL`  
  - Pourquoi : endpoint des fonctions (transcription/analyses).  
  - Où récupérer : Supabase Dashboard → Project ref → `https://<ref>.functions.supabase.co/api`.  
  - Valeur prod : `https://usuyppgsmmowzizhaoqj.functions.supabase.co/api`.  
  - Où placer : variable EAS en `plaintext` (`eas env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_API_URL --value https://usuyppgsmmowzizhaoqj.functions.supabase.co/api`).
- [ ] `EXPO_PUBLIC_MOCK_MODE=false`  
  - Pourquoi : s’assurer que les services réels sont utilisés en prod.  
  - Valeur prod : `false`.  
  - Où placer : variable EAS en `plaintext` (`eas env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_MOCK_MODE --value false`) ou dans le profil `env` si besoin.
  - Gate release : vérifier dans les logs du build que le service mock n'est pas sélectionné.

## Guest sessions (Play Integrity – v1)
- [x] `EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER`
  - Pourquoi : initialiser le provider Play Integrity côté app (Android).  
  - Où récupérer : Google Cloud Console → Project number (pas Project ID).  
  - Valeur locale câblée : `359653779023` dans `eas.json` (`preview`, `release`, `production`, `production-apk`) et `.env.teststore`.
  - Où placer : variable EAS en `plaintext` (`eas env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER --value 359653779023`).
  - Gate release : confirmer que `359653779023` est bien le Project number Google Cloud, puis vérifier que les warnings `Missing EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER` disparaissent en build Internal Testing/prod.
- [ ] `PLAY_INTEGRITY_SERVICE_ACCOUNT_JSON_BASE64`  
  - Pourquoi : vérifier les tokens Play Integrity côté Edge Function.  
  - Où récupérer : Service account JSON (Google Cloud Console).  
  - Où placer : secret Supabase Functions (base64 du JSON).
- [ ] `PLAY_INTEGRITY_PACKAGE_NAME`  
  - Pourquoi : valider que le token correspond au bon package.  
  - Valeur prod : `com.tanuki75.noctalia`.  
  - Où placer : secret Supabase Functions (plaintext).
- [ ] `PLAY_INTEGRITY_STRICT` (transition ouverte le 2026-10-28, absent tant qu'elle dure)
  - Pourquoi : les versions Android actuelles envoient `requestHashSeed`. Le serveur recalcule alors `sha256(fingerprint:seed)` et lie le jeton Play Integrity au fingerprint de la session. Les versions plus anciennes n'envoient pas cette graine et restent acceptées tant que ce secret est absent.
  - Valeur : `true` met fin à la transition. Toute session invité Android doit alors fournir la graine et un jeton demandé il y a moins de 10 minutes (`request_hash_seed_missing`, `token_stale`).
  - Avant de l'activer : dans les logs `[api] /guest/session android integrity`, vérifier que `binding: "legacy"` a disparu et que `tokenAgeSeconds` reste nettement sous 600. Les testeurs doivent aussi avoir une version qui envoie la graine.
  - Où placer : secret Supabase Functions (plaintext).
- [ ] `GUEST_SESSION_SECRET`  
  - Pourquoi : signer les tokens `x-guest-token`.  
  - Où placer : secret Supabase Functions (plaintext, long random).
- [ ] `TURNSTILE_SECRET_KEY` (invités web, 2026-08-19)  
  - Pourquoi : vérifier côté API le jeton Cloudflare Turnstile envoyé par `POST /guest/session` avec `platform: 'web'`. Sans ce secret, les sessions invité web restent refusées (fail-closed).  
  - Où récupérer : Cloudflare Dashboard → Turnstile → widget `dream.noctalia.app` (mode Managed, action `guest_session`).  
  - Où placer : secret Supabase Functions (plaintext).
- [ ] `EXPO_PUBLIC_TURNSTILE_SITE_KEY` (invités web)  
  - Pourquoi : clé publique du même widget, lue par `shared/auth/turnstileWeb.ts` ; sa présence active le parcours invité sur le web (analyse IA sans compte).
  - Où placer : environnement du build web (`.env`/Cloudflare Pages) — valeur publique, jamais le secret.
## Google OAuth (auth)
- [x] `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`  
  - Pourquoi : OAuth web + échange d’ID token pour Supabase.  
  - Où récupérer : Google Cloud Console → Credentials → OAuth 2.0 Client IDs → Web client (https://console.cloud.google.com/apis/credentials).  
  - Valeur : `359653779023-6hivlgk9tpgq9g8ng5qpoipjjs780m8h.apps.googleusercontent.com`.  
  - Où placer : variable EAS en `plaintext` (ex : `eas env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value 359653779023-6hivlgk9tpgq9g8ng5qpoipjjs780m8h.apps.googleusercontent.com`) + config Supabase provider (Authorized client IDs, Skip nonce).
- [x] `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`  
  - Pourquoi : client natif Android pour Google Sign-In (doit inclure SHA-1 Play).  
  - Où récupérer : Google Cloud Console → Credentials → OAuth 2.0 Client IDs → Android client (https://console.cloud.google.com/apis/credentials) avec SHA-1 Play + dev.  
  - Valeur : `359653779023-b2ehl3qp5eas6b8ncu4cenjbtb3ivqfp.apps.googleusercontent.com`.  
  - Où placer : variable EAS en `plaintext` (ex : `eas env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID --value 359653779023-b2ehl3qp5eas6b8ncu4cenjbtb3ivqfp.apps.googleusercontent.com`).
- [x] `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (si iOS)  
  - Pourquoi : client natif iOS pour Google Sign-In.  
  - Où récupérer : Google Cloud Console → Credentials → OAuth 2.0 Client IDs → iOS client (https://console.cloud.google.com/apis/credentials).  
  - Valeur : `359653779023-d3ddevr4qepqa13uqlv1ckd0th6k79gf.apps.googleusercontent.com`.  
  - Où placer : variable EAS en `plaintext` (ex : `eas env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID --value 359653779023-d3ddevr4qepqa13uqlv1ckd0th6k79gf.apps.googleusercontent.com`) + plugin config (reversed ID si nécessaire).

## RevenueCat (abonnements)
- [x] `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`
  - Pourquoi : clé SDK RevenueCat côté Android pour les achats In-App.  
  - Où récupérer : RevenueCat Dashboard → Project → API Keys → Public SDK Key (Android) (https://app.revenuecat.com/projects).  
  - Valeur RevenueCat MCP confirmée pour `Noctalia (Play Store)` / `com.tanuki75.noctalia` : `goog_BFWJqTqAtQUnwYisczZcZrnsanw`.
  - Où placer : variable EAS en `plaintext` (ex : `eas env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_REVENUECAT_ANDROID_KEY --value goog_BFWJqTqAtQUnwYisczZcZrnsanw`).
  - État local : valeur câblée dans `.env.playstore` et dans `eas.json` (`preview`, `release`, `production`, `production-apk`).
  - Test Store QA : `.env.teststore` et le profil EAS `revenuecat-teststore` doivent utiliser la clé `test_zqltcBoDiTWPWmuyXTXTbYkJPrz` et ne doivent jamais servir à une soumission Play.
  - Produits RevenueCat/Google Play confirmés : `noctalia_plus:monthly` et `noctalia_plus:annual`.
- [x] `EXPO_PUBLIC_REVENUECAT_IOS_KEY` (si iOS, présente dans l'environnement EAS `production`, vérifiée le 2026-11-06)  
  - Pourquoi : clé SDK RevenueCat côté iOS.  
  - Où récupérer : RevenueCat Dashboard → Public SDK Key (iOS) (https://app.revenuecat.com/projects).  
  - Où placer : variable EAS en `plaintext` (ex : `eas env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_REVENUECAT_IOS_KEY --value <public_sdk_key_ios>`).
- [ ] `EXPO_PUBLIC_REVENUECAT_WEB_KEY`  
  - Pourquoi : clé SDK RevenueCat côté web (si paywall web).  
  - Où récupérer : RevenueCat Dashboard → Public SDK Key (web) (https://app.revenuecat.com/projects).  
  - Où placer : variable EAS en `plaintext` (ex : `eas env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_REVENUECAT_WEB_KEY --value <public_sdk_key_web>`).
  - Note locale : `app.json` contient un fallback web de test; ne pas le traiter comme preuve d'un paywall web production.

## Expo / EAS
- [ ] Creds Android (keystore ou Play App Signing via EAS)  
  - Pourquoi : signature requise pour publier sur Play.  
  - Où récupérer : soit générer via `eas credentials`, soit exporter le keystore prod.  
  - Où placer : EAS credentials (dashboard ou `eas credentials --platform android`).
  - Gate release : récupérer le SHA-1 utilisé et l'ajouter au client OAuth Android si nécessaire; pour Play, ajouter aussi le SHA-1 App Signing de la Play Console.
- [ ] Service account Google Play (JSON)  
  - Pourquoi : pour `eas submit` / `--auto-submit`.  
  - Où récupérer : Google Play Console → Paramètres développeur → Comptes de service → créer clé JSON.  
  - Où placer : EAS credentials (dashboard) ou upload via `eas credentials`.

## Hébergement web (si export)
- [ ] URL hébergement + HTTPS actif  
  - Pourquoi : micro web exige HTTPS et OAuth a besoin des origines/redirects finales.  
  - Où récupérer : URL finale de l’hébergeur.  
  - Où placer : Google OAuth (Authorized origins/redirects) + config Supabase si nécessaire.

## Documents légaux / store
- [ ] URL Privacy Policy  
  - Pourquoi : exigée par Play + fiche Data Safety (collecte audio/texte + identifiants).  
  - Où récupérer : page hébergée (site ou CMS).  
  - Où placer : Google Play listing + éventuel lien dans l’app/website.
- [ ] Fiche Data Safety Google Play
  - Pourquoi : l'app manipule micro, transcripts/texte de rêves, identifiants auth et données d'achat.
  - Où placer : Google Play Console → App content → Data safety.
- [ ] Assets Play Store
  - Pourquoi : la soumission requiert au minimum listing, screenshots, icône 512px et feature graphic 1024x500.
  - Où placer : Google Play Console → Store listing.
- [ ] Politique de support / suppression de compte
  - Pourquoi : réduire le risque de rejet review et couvrir les demandes utilisateur.
  - Où placer : app/website + liens Play Console.

## Validation release à noter
- [ ] Checklist Android détaillée : `doc_web_interne/docs/android-release-checklist.md`
- [ ] `npm run typecheck:app`
- [ ] `npm run lint`
- [ ] `npm test -- --runInBand --watchman=false`
- [ ] `npx expo install --check`
- [ ] `npx expo-doctor`
- [ ] `eas build --platform android --profile production`
- [ ] Test depuis Google Play Internal Testing avec compte testeur licencié
- [ ] Vérification Google Sign-In, RevenueCat, Play Integrity, enregistrement audio, navigation et restauration d'achats

Notes pratiques
- Stocker tous ces secrets dans EAS (Commandes : `eas secret:create --scope-project --name ... --value ...`).
- Vérifier la cohérence des IDs client Google avec les SHA-1 Play et la config Supabase (Google provider “Skip nonce check” activé, Authorized Client IDs renseignés).
