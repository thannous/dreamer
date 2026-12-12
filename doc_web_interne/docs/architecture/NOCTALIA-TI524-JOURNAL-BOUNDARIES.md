# TI-524 — Première extraction des frontières du Journal

Base : `master` au commit `f101aab9f`, après fusion de #121, #122 et #123. Ce lot déplace les responsabilités établies sans migration de données ni changement de l'algorithme de synchronisation.

L’extraction a gardé les replis des clients distribués et les identités
distantes, même quand deux dates coïncident. Les [lectures et mutations](../../../apps/dreamer/features/journal/remote/__tests__/),
les [médias](../../../apps/dreamer/features/journal/media/__tests__/) et la
[file](../../../apps/dreamer/features/journal/sync/__tests__/) ont des tests
indépendants.

La qualification Android de la base fusionnée est conservée dans [le rapport TI-531](NOCTALIA-TI531-JOURNAL-QUALIFICATION.md). Elle ne constitue pas à elle seule une validation d'un commit d'extraction ultérieur ni une preuve Play/release.

L’étape des uploads et transitions est partie de `ee591ed5e` (#124), celle du
transport de `4ac7ff589` (#125) et celle de la coordination de `89b856293`.
La conservation des comportements d’upload, y compris les replis en cas
d’échec, évitait de modifier la politique de stockage pendant ces extractions.

Les huit tests du moteur s'exécutent dans le projet Jest Node `journal`, sans mock de React ou du stockage natif. Ils couvrent les écritures concurrentes avec erreur disque, le reçu stable au retry, le replay concurrent, la suppression pendant préparation, la dépendance snapshot, la liaison spéculative et le changement de compte, la réponse tardive et la réactivation du cycle de vie. Les 44 tests historiques du hook sont conservés ; un test supplémentaire verrouille l'identité des callbacks lorsque seul le réseau change.

Les quatre déplacements couvrent les frontières données, médias et synchronisation prévues pour TI-524. La validation native d'un ancien commit ne vaut pas validation de ce lot ; la base réelle, les contrôles de types, les tests liés et la revue indépendante restent des preuves distinctes. Aucun gain de performance ni qualification Play n'est déduit de cette extraction.
