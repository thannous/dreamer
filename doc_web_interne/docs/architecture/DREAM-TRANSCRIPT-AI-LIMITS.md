# Récit original et contexte IA

Décision produit validée le 9 septembre 2026 : **10 000 caractères de récit dans la copie transmise à l’IA**, au lieu de 6 000.

- Le récit original reste la source de vérité, intégral et rééditable. Ce seuil n’est pas un `maxLength` du champ de saisie ni une troncature du stockage.

Le [test de contrat](../../../scripts/architecture-contract.test.mjs) vérifie
la taille de la copie et le signalement de la troncature dans les langues du chat.

Cette décision étend le contexte disponible, sans garantir qu’un modèle utilisera chaque détail. Le contexte maximal peut augmenter le coût et la latence des récits dépassant l’ancien seuil. Aucun changement de quota ni de modèle.

Livraison du code et déploiement Supabase sont deux étapes distinctes : cette modification ne constitue pas une preuve de mise en production.
