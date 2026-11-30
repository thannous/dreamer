# PeerPush free product update draft — 2026-08-10

Status: **prepared, not published**. Play gate 1 is **satisfied** as of
2026-08-18: Production live is versionCode **54** since 9 August 23:47. This
file still does not authorize a PeerPush post, profile edit, relaunch,
promotion, purchase or any other external action.

## Purpose

Use one factual, free product update to refresh the existing followed PeerPush
listing after the Android hotfix is publicly available. This may create a fresh
crawlable section on the existing referring page, but it does not create a new
referring domain and must not be presented as a Domain Rating gain.

## Draft copy

**Title**

Noctalia 3.1: richer dream statistics on Android

**Body**

Noctalia 3.1 is now available on Google Play. The richer Statistics page helps
dreamers see their journaling rhythm, while Noctalia Plus members can explore
dominant emotions and how recurring themes evolve over time.

The release also improves Android startup, navigation stability,
accessibility, and reliability. Noctalia remains a private journaling and
reflection tool, not a medical product.

Google Play:
https://play.google.com/store/apps/details?id=com.tanuki75.noctalia

## Evidence source

- [The Play 3.1.0 release notes](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/doc_web_interne/docs/noctalia-3.1.0-google-play-patch-notes.md) record the
  approved 3.1 feature wording and the 2026-08-18 Play state: live **54**,
  candidate **57** created but not sent for review.
- `app.json` and `package.json` identify the app version as `3.1.0`.
- The existing PeerPush listing is self-canonical, `index, follow`, and links
  directly to Noctalia with `rel="noopener"` only.

## Mandatory pre-publication gates

1. Confirm in Google Play that hotfix version code `54` or a later version is
   active in Production. **Confirmed 2026-08-18 ~19:55 Europe/Paris**: 54 is
   live at 100% since 9 August 23:47; 53 is deactivated. Re-check immediately
   before any separately authorized PeerPush publish. A later 57 candidate
   exists but is not yet sent for review and is not required for this gate.
2. Re-open `https://peerpush.com/p/noctalia` and stop if an equivalent 3.1
   update already exists.
3. Confirm the public listing still links to `https://noctalia.app/` and remains
   indexable.
4. Publish only the title and body above. Do not activate relaunch, promotion,
   newsletter, social, guest-blog or paid-placement controls.
5. Record the accepted post state and then verify the rendered public update.
   Do not claim indexing, an AI citation, referral traffic or DR movement from
   the submission alone.

## Separate authorization required

> J'autorise la publication gratuite de la mise à jour PeerPush préparée pour
> Noctalia 3.1, uniquement après confirmation publique du hotfix Android 54 ou
> ultérieur, sans modification de profil, relaunch, promotion, achat ni autre
> publication.

The existing D4 profile-correction authorization remains separate. Approval of
this product update must not be treated as approval to add Google Play to the
profile, change `Photo Creation` to `Self-Reflection`, alter the target audience
or save any other field.
