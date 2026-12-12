# TI-518 — Lucid possède ses observations d'entraînement

Décision d'architecture du 7 septembre 2026. Base : `795878a76`, après fusion du
lot A. Implémentation et preuves locales dans le lot B ; qualification native
distincte dans [TI-531](https://linear.app/ti-max/issue/TI-531).

## Problème

La composition racine montait `DreamsProvider` dans les deux variantes. Le
provider Lucid et six routes lisaient ensuite ce store pour leur journal, leurs
signes et les exercices. Ouvrir Lucid pouvait donc charger ou migrer le Journal
sans action d'import. Retirer seulement le provider aurait cassé ces écrans et
interprété les sources absentes comme des suppressions.

## Décision

Lucid tire ses observations de ses propres expériences. La provenance reste
essentielle pour respecter les choix de l’utilisateur. Un droit commercial
partagé ne vaut jamais consentement au partage des récits.

Les références historiques du Journal sont conservées dans le scope qui les
possédait, sans lecture implicite de leur récit. Une source devenue inaccessible
par séparation produit ne constitue pas une suppression demandée. Les décisions
de signes et préférences Atlas correspondantes ne doivent pas être effacées ou
réassociées silencieusement à une observation portant un texte similaire.

## Limites et alternatives

- Un store factice `DreamsProvider` vide masquerait le couplage et détruirait la
  traçabilité des anciennes décisions : écarté.
- Copier tous les rêves Journal au démarrage serait un import non consenti :
  écarté. L'import volontaire relève de TI-522 et des autorisations TI-560.
- Déplacer les dossiers, créer un workspace ou un second build maintenant ne
  résoudrait pas à lui seul la dépendance de données : reporté à TI-561.
- La séparation de composition ne prouve pas l'absence de modules Journal dans
  le bundle ni une baisse mesurée du temps de démarrage. Ces preuves restent
  distinctes des tests d'absence d'appels au runtime.

Les [tests d’observations](../../../apps/lucid/core/lib/__tests__/observations.test.ts)
et de [composition](../../../apps/lucid/tests/routes/lucidRootLayout.test.tsx)
couvrent ces frontières.

Le [contrat de marque](../../../specs/noctalia-brand-contract.md) définit les
promesses utilisateur ; ce document décrit la décision technique correspondante.
