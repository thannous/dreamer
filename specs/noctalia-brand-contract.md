# Noctalia — contrat de marque et responsabilités produit

Décision de cadrage confirmée le 6 septembre 2026 ; revue des sources au commit
`4e2b57334756c992fe132568fbb53127263d190c` (8 septembre). Suivi :
[TI-558](https://linear.app/ti-max/issue/TI-558), epic
[TI-513](https://linear.app/ti-max/issue/TI-513).

Noctalia accompagne le repos et l'exploration personnelle des rêves. Chaque
application doit apporter sa valeur seule. « Noctalia Journal », « Noctalia
Lucid » et « Noctalia Meditation » sont les noms de travail de cette matrice,
pas une décision de renommage public, de domaine ou d'identifiant natif.

## Promesses et frontières

| Produit | Promesse | Données possédées | Pont facultatif |
| --- | --- | --- | --- |
| Journal | Conserver un rêve, le retrouver et réfléchir à ce qu'il évoque pour soi | Récits, médias, hypothèses d'analyse, associations personnelles | Import choisi et explicité vers Lucid, prévu par TI-522 ; pas de transfert implicite |
| Lucid | Développer une pratique du rêve lucide en protégeant son repos | Observations matinales, notes vocales locales, décisions sur les signes, plans et récupération | Le compte commun ne donne pas consentement au chargement du Journal ; synchronisation Lucid et import Journal sont distincts |
| Meditation | Préparer le repos avec une pratique simple et une écoute fiable | Préférences, historique de pratique, progression, position de lecture, droits d'univers | Découvrir les autres apps reste facultatif ; aucun abonnement commun requis |

Une observation Lucid est utile à l'entraînement et n'est pas un doublon à
supprimer du Journal. Les Atlas, laboratoires et univers existants restent
accessibles par découverte progressive. Ce cadrage ne retire aucune de ces
capacités et ne crée pas un nouvel onboarding général.

## Trois parcours d'acceptation

| Produit | Première utilisation | Retour | Refus de permission | Réseau absent |
| --- | --- | --- | --- | --- |
| Journal | Saisir un fragment, sauvegarder, le rouvrir ; réflexion facultative | Retrouver le récit et ses associations après redémarrage | Refus micro : saisie texte disponible | Récit conservé localement ; échec visible et nouvelle tentative sans perte de brouillon |
| Lucid | Quatre écrans d'entrée, prochaine action expliquée, observation matinale locale | Relire l'observation, confirmer un signe traçable, suivre un exercice ou récupérer | Refus micro/notifications : texte et pratique manuelle conservés | Boucle locale après redémarrage ; zéro lecture/synchronisation Journal même connecté |
| Meditation | Choisir intention/durée puis une séance disponible | Reprendre à la bonne position sans relance spontanée | Refus notifications : écoute manuelle intacte | Lire les pistes effectivement disponibles ; afficher honnêtement une indisponibilité, conserver les droits connus |

Indicateur principal Journal : sauvegarde retrouvée. Lucid : exercice compris
sans dégradation déclarée du repos. Meditation : séance lancée ou reprise sans
interruption inattendue. Aucun objectif de temps passé maximal, score
psychologique ou garantie de rêve lucide. Ces indicateurs sont des critères de
qualification ; ce document n'affirme pas qu'une instrumentation existe déjà.

## Ton et présentation

Distinguer ce que la personne a rapporté, ses associations, les hypothèses
d’analyse et les informations éducatives sourcées. Le Journal et Meditation
tutoient en français et conservent le même registre familier dans leurs autres langues.
Une erreur doit nommer le problème et proposer une prochaine étape sans
culpabiliser. Une promesse de diagnostic, de guérison ou de résultat garanti
reste excessive même si une mention légale l’accompagne.

La direction artistique commune validée le 6 novembre 2026 associe l’encre
et le champagne au papier ivoire, Fraunces aux titres et Outfit à l’interface.
Les illustrations et les compositions restent propres à chaque application.

[Vocabulaire](../shared/i18n/__tests__/i18nVocabulary.test.ts) ·
[Contraste et palette](../scripts/check-brand-tokens.js) ·
[Lucid](noctalia-lucid-trainer.md) · [Meditation](noctalia-meditation.md)

## Registre des preuves au 8 septembre 2026

La [matrice de qualification initiale](https://github.com/thannous/dreamer/blob/23a1e4f5cec3bc9f007155bb634b568cf1e9fe69/specs/noctalia-brand-contract.md#L26-L43) et
les [décisions en attente à cette date](https://github.com/thannous/dreamer/blob/23a1e4f5cec3bc9f007155bb634b568cf1e9fe69/specs/noctalia-brand-contract.md#L90-L104) décrivent
l’état observé lors de la revue. Les parcours actuels peuvent avoir évolué.

Le [lot B](../doc_web_interne/docs/architecture/NOCTALIA-LOT-B-VALIDATION.md) documente l'autonomie runtime Lucid et les frontières testées ; son absence de preuve native reste explicite. Le [lot Journal TI-531](https://github.com/thannous/dreamer/blob/ee591ed5e1d8224164ad56489f664e0087a1b65a/doc_web_interne/docs/architecture/NOCTALIA-TI531-JOURNAL-QUALIFICATION.md) qualifie le jeu initial de 2 501 rêves, la pagination, la suppression hors ligne et les changements de compte sur émulateur Android API 36. Après la suppression volontaire, 2 500 rêves restent dans le compte A et un dans B.

Cette qualification du Journal ne valide ni le lecteur Meditation ni le parcours Lucid et ne prouve aucune publication Play/App Store. Les anciens états « source Journal encore couplée » sont remplacés ici par le comportement du code fusionné ; le suivi natif reste dans TI-518/531. Les noms publics, tarifs affichés par les stores et textes marketing publiés ne sont pas modifiés par cette mise à jour.


## Consolidation de preuve — 8 septembre 2026

La [matrice de capacités et de données](../doc_web_interne/docs/architecture/NOCTALIA-CAPABILITIES-2026-09-08.md), intégrée par #135, précise par produit permissions, refus, stockage, transmission, partage et suppression. Les descriptions caméra/photothèque et Face ID inutiles sont retirées de la configuration Lucid ; l’enregistrement est désactivé dans Meditation. Ces retraits sont vérifiés par introspection et nécessitent un prochain binaire pour modifier les permissions installées.

Le partage individuel texte/image d’un rêve Journal ne constitue pas un export structuré exhaustif du journal. L’export structuré Lucid n’inclut pas son snapshot HealthKit ni une sauvegarde exhaustive de ses fichiers audio. Aucun export universel des trois produits n’est promis.

La synchronisation Journal a achevé son extraction dans #132 (TI-524). Le lecteur et la persistance Meditation sont intégrés via #133 : [contrat de persistance](../doc_web_interne/docs/architecture/NOCTALIA-TI526-LIBRARY-PERSISTENCE.md) et mesures de rendu (Git history). Ces preuves de source et de tests ne clôturent pas les interruptions natives : la qualification du 8 septembre a identifié une ancienne piste restant active après changement de séance, en cours de correction dans TI-525/531.

La réflexion proportionnelle TI-559 et la découverte facultative TI-523 sont des livraisons distinctes du contrat de marque. Une promotion ne lit pas les rêves, ne relie pas les comptes et ne vaut pas consentement à l’import. TI-560 doit établir l’identité client et les droits serveur avant l’activation de l’import distant TI-522 ; la compatibilité des sessions historiques doit être explicitement traitée.

Le cadrage de marque peut être accepté indépendamment des qualifications de chaque fonctionnalité. Les travaux natifs, la qualité réelle des générations et les publications restent suivis dans leurs tickets respectifs, sans transformer « codé » ou « fusionné » en « distribué ».
