# TI522 — Sessions et parcours d’import volontaire

## Décision

L’import utilise deux autorités produit distinctes et le consentement serveur de TI560. Le client Supabase historique reste inchangé. Une session legacy ne devient jamais une autorité Journal ou Lucid par un booléen local ou des métadonnées utilisateur.

Le consentement OAuth et la confirmation de l’import sont distincts.
L’utilisateur doit comprendre le périmètre, la provenance et le devenir des
copies locales après révocation. Les [tests du parcours](../../../apps/lucid/tests/routes/lucidJournalImport.test.tsx)
et [des sessions](../../../apps/lucid/features/journal-import/__tests__/)
couvrent l’intégration locale.

## Conditions de qualification

Les tests locaux du propriétaire et du lecteur ne suffisent pas à livrer ce parcours. La preuve complète nécessite un issuer joignable par le navigateur et l’application, deux clients publics enregistrés, leurs callbacks et mappings privés, ainsi qu’une page de consentement réellement servie. Le banc jetable permet cette qualification sans activer la production.

Les contrats existants de commerce, Apple et suppression globale ne sont pas élargis par ce lot. Une bascule globale de l’authentification vers des tokens produit doit attendre leur prise en charge explicite. Aucun déploiement, enregistrement client ou modification de production n’est inclus dans cette décision.
