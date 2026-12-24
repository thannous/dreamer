# Noctalia Lucid — contrat produit

Lucid accompagne la pratique du rêve lucide en trois temps. L’attention en journée
prépare une séance au coucher et un bilan au réveil. Les tendances servent à
adapter la pratique. Le repos passe toujours avant la progression.

## Pratique et sécurité

Le [contrat de marque](noctalia-brand-contract.md) distingue les observations
Lucid des récits du Journal. La pratique quotidienne doit rester possible hors
ligne, sans compte ni autre application. Le coach s’appuie sur les observations
locales. Les résultats restent incertains, surtout avec peu d’essais.

Le produit relève du bien-être et de l’auto-observation. Il ne propose aucun
diagnostic ni aucune garantie de résultat. L’aide explique quand suspendre la
pratique et demander l’avis d’un professionnel. Un retard dans un programme
ne justifie jamais de réduire le temps de sommeil.

L’entrée en quatre écrans débouche sur un premier plan personnalisé.
Les demandes de permission arrivent après explication et la pratique manuelle
reste accessible en cas de refus. Les formulaires du matin et de test de réalité
commencent vides pour éviter de comptabiliser une observation fictive.
Les signaux nocturnes sont facultatifs. Un signal manqué expire.
Un seul son sert de signal : un carillon distinct des ambiances, identique dans
l’aperçu, l’entraînement et la nuit. Les signaux se placent dans les dernières
heures, à rebours de l’heure habituelle de réveil, sans prétendre détecter une
phase de sommeil. L’entraînement au coucher associe ce son à l’observation de
l’instant ; il suit les mêmes protections que les signaux et reste facultatif.

[Contenu et précautions](../apps/lucid/core/lib/__tests__/content.test.ts) ·
[Priorités du coach](../apps/lucid/core/lib/__tests__/safety.test.ts) ·
[Signaux et limites](../apps/lucid/core/lib/__tests__/audio.test.ts) ·
[Entraînement au signal](../apps/lucid/features/signal-training/__tests__/useLucidSignalTraining.test.ts) ·
[Durée des sons embarqués](../scripts/spec-contracts.test.mjs)

## Consentement et portabilité

Un compte, une synchronisation, un transfert au Journal, une mesure produit et
l’acceptation des conditions audio représentent des choix distincts. La lecture
des données de sommeil exige une démarche volontaire. Un résultat vide ne
permet pas de déduire un refus. Les enregistrements vocaux restent locaux.
L’export structuré n’inclut ni les fichiers vocaux ni les données HealthKit.

L’[identité commune](../doc_web_interne/docs/LUCID_TRAINER_SHARED_IDENTITY_ADR.md)
ne suffit pas à autoriser un [import de récits](adr-002-interapp-authorization.md).
Le résumé catégoriel partagé par [lien](../apps/lucid/core/lib/__tests__/deepLinks.test.ts)
reste distinct de cet import.

[Modèle](../apps/lucid/core/lib/model.ts) ·
[Conflits](../apps/lucid/core/lib/__tests__/domain.test.ts) ·
[Stockage et synchronisation](../apps/lucid/core/services/__tests__) ·
[HealthKit](../apps/lucid/features/healthkit/__tests__)

## Présentation

La décision du 6 novembre 2026 remplace la nuit jade par le champagne sur
encre et le papier ivoire. Fraunces donne une voix aux titres d’écran et
aux rares phrases de principe. Les libellés, listes et boutons restent
en Outfit pour faciliter le balayage visuel. Le fond opaque doit suffire
à la lecture lorsque les effets sont réduits. Chaque état de sécurité
est explicite, y compris sans couleur.

## Qualification

[Architecture](../doc_web_interne/docs/LUCID_TRAINER_ARCHITECTURE.md) ·
[Contrôles de configuration](../scripts/check-lucid-trainer-gates.js) ·
[Qualification sur appareil](../doc_web_interne/docs/LUCID_TRAINER_RELEASE.md)

La [revue du 8 septembre 2026](https://github.com/thannous/dreamer/blob/23a1e4f5cec3bc9f007155bb634b568cf1e9fe69/specs/noctalia-lucid-trainer.md#L1-L14), à partir de `d2bc25936`,
distingue la séparation du Journal, les permissions et la preuve sur appareil.
L’[inventaire historique du 20 août](https://github.com/thannous/dreamer/blob/23a1e4f5cec3bc9f007155bb634b568cf1e9fe69/specs/noctalia-lucid-trainer.md#L629-L760)
conserve les mesures, les limites de couverture, les parcours Maestro retirés
et l’état de publication observé à cette date.
[Passation du 17 août 2026](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/doc_web_interne/docs/LUCID_TRAINER_HANDOFF.md).
