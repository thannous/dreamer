# RG — Mode invité (guest)

L’invité peut essayer Dreamer avant de créer un compte. Son journal reste
sur cet appareil. En cas de perte du téléphone ou d’effacement des données,
aucune copie distante ne permet de le restaurer.

## Enregistrement et crédits

Supprimer un récit ne doit pas permettre de contourner la limite d’essai.
Le cumul des enregistrements locaux suit donc une règle différente des
crédits mensuels. La première lecture offerte avec son illustration permet
de découvrir le résultat sans entamer ces crédits.

- [Limites de l’application](../../../apps/dreamer/features/quota/limits.ts) et [parité avec l’API](../../../scripts/spec-contracts.test.mjs)
- [Écritures interrompues, suppression et reprise](../../../apps/dreamer/features/quota/providers/__tests__/GuestDreamCounter.test.ts)
- [Renouvellement des crédits et remboursements](../../../scripts/ti528/leases-local.test.ts)

## Collection de cartes (guest)

Décision du 25 octobre 2026. L’invité prépare sa collection sans détenir de
cartes. Le premier compte peut ainsi reconnaître les découvertes faites
avant l’inscription. Voir [la collection](../../../apps/dreamer/features/badges/README.md).

## Passage guest → compte (création / connexion)

Le risque principal lors du transfert est d’attribuer un récit privé au
mauvais compte après une interruption ou un changement d’utilisateur.
Les [tests de migration](../../../apps/dreamer/features/journal/__tests__/useDreamPersistence.test.tsx)
couvrent ces cas ainsi que la reprise après un envoi partiel.
