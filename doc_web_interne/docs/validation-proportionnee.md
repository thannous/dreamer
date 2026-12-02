# Validation proportionnée des changements Noctalia

Cette règle s'applique à Journal, Lucid et Meditation. Le risque du comportement
modifié détermine les vérifications ; le nombre de tests n'est pas un objectif.
Les commandes disponibles restent celles des `package.json` et des guides locaux.

Le contrat fonctionnel actuel prime sur une ancienne attente de test. Les décisions
datées et résultats antérieurs restent des faits historiques, pas des interdictions
permanentes d'évolution. TesterArmy reste le choix par défaut pour les parcours
nouveaux ou affectés ; les interfaces et assertions critiques sont réellement testées.

## La politique en pratique

On choisit les vérifications selon ce qui a changé et les conséquences possibles
d'une régression. Pendant le développement, le tableau ci-dessous aide à choisir
entre une simple relecture, une inspection visuelle, un parcours utilisateur ciblé
ou des vérifications plus larges des données et des cas d'échec.

- **Parcours utilisateur.** Pour une fonctionnalité nouvelle ou modifiée, on
  privilégie un parcours TesterArmy sur l'interface concernée, avec des
  assertions précises sur les résultats importants. Un test isolé complète ce
  parcours lorsqu'il couvre un risque concret que celui-ci ne peut pas vérifier
  de façon sûre ou fiable. Un parcours avec des services simulés vérifie
  l'application dans cet environnement ; il ne prouve pas la production.
- **Simulateurs et émulateurs.** Sur la machine équipée du pilote, Simlock
  coordonne le pool partagé d'appareils virtuels iOS et Android : il permet de
  réserver un appareil de manière exclusive pour éviter que plusieurs agents
  ne le pilotent en même temps. On rend sa réservation en fin d'utilisation.
  Les appareils du pool pilote sont réinitialisés à la libération : utiliser
  uniquement des appareils de QA jetables et préserver les données personnelles.
  TesterArmy exécute les parcours ; l'identification de la Release et le verrou
  du lanceur restent nécessaires. Un `run` natif sans `E2E_DEVICE` réserve et
  libère automatiquement un appareil Simlock ; un appareil explicitement nommé
  conserve le parcours existant. Les commandes de liste et de build ne réservent
  pas d'appareil. Sur cette machine,
  la procédure du pilote est dans `~/Projects/infra-ops/simlock-pilot/README.md` ;
  voir aussi les [procédures natives](repository-operations.md#native-journeys-and-inspection).
- **Avant chaque push.** Après `git fetch origin master`, on lance
  `npm run verify:pr` sur le commit à envoyer. Cette commande sélectionne les
  contrôles pertinents et, pour les changements web concernés, les parcours
  touchés et les parcours essentiels. La sélection par zones reste le socle ;
  selon la révision et sa configuration, un filtre IA facultatif peut ajouter
  d'autres parcours. Avec une preuve échouée ou incomplète, on ne pousse pas : le
  hook `pre-push` refuse un push vers `master` sans preuve réussie, et se
  contente d'afficher la preuve pour les autres branches. Voir les
  [détails de la sélection](repository-operations.md#local-validation-and-ci).
- **Avant une release de l'application.** On lance l'exploration
  `npm run test:bugbash:prerelease` en environnement simulé. Chaque bug confirmé
  devient un test reproductible qui échoue sur le comportement attendu, puis
  passe après correction. `npm run verify:release` exécute notamment ces
  reproductions. Une liste vide de reproductions ne prouve pas que l'exploration
  a été effectuée ni que ses observations ont été traitées ; voir la
  [procédure de triage](../../tools/e2e/tests/bugbash/README.md).
- **Preuve et limites.** On conserve la révision, l'environnement, le résultat,
  la commande et les éléments utiles au diagnostic. Une preuve web simulée,
  un test sur simulateur, une vérification sur appareil physique et une
  publication sont des étapes distinctes. Une preuve absente ou une exécution
  incomplète ne compte pas comme un succès.

On réutilise les preuves encore valides et les tests existants ; on relance ou
on ajoute un contrôle lorsqu'un changement ou un risque le justifie. Si le
produit évolue, on adapte les anciennes attentes avec leur raison et un
contre-exemple pertinent, sans effacer les résultats historiques ni supprimer
les protections qui restent utiles.

## Évolution des contrats et outils

Avant de reproduire un ancien rouge, identifier le résultat attendu aujourd'hui.
Si le produit a changé, actualiser l'attente avec sa raison et un parcours ciblé,
en conservant l'ancien résultat et son contexte. Un contre-exemple historique
utile reste informatif ; une assertion encore pertinente reste un contrôle actuel.
Ne pas reclasser un ancien rouge comme passé ou supprimer implicitement un
contrôle existant (hook, classification ou job CI). Une nouvelle fonction n'attend pas une parité historique sans rapport
avec son comportement ni la disponibilité d'un appareil physique non requis.

Pour une mise à jour compatible, vérifier les peers, le loader et la documentation
installée, isoler les dépendances et essayer un parcours représentatif avec son
rapport/cleanup. Adopter la version épinglée quand les contrôles pertinents passent,
sans nouvelle demande générique d'autorisation dans le même travail demandé.
Un nouveau provider, budget, EAS/Store ou acte de publication garde sa limite propre.

Les contrôles isolés servent un mode d'échec concret inaccessible au parcours
(par exemple un receipt corrompu ou un signal). Décrire cette lacune et garder les
contrôles qui la détectent ; l'ordre chronologique test/code n'est pas un gate.

Pour le natif demandé, un projet manquant peut être généré dans le worktree isolé,
après vérification SDK/profil, avec `prebuild --no-install` explicite de préférence.
Ne pas régénérer le checkout primaire ou le projet d'une autre tâche. Réutiliser
un projet et un binaire seulement si leurs inputs pertinents restent compatibles.

| Changement | Vérifications attendues |
| --- | --- |
| Documentation, texte sans impact de mise en page ou de comportement | Relecture, liens concernés et contrôle du diff ; aucune suite applicative. |
| Petite retouche visuelle | Lint ciblé et inspection de l'écran ; contraste et texte agrandi si concernés. |
| Fonctionnalité | Tests ciblés du comportement et des régressions plausibles, lint/types pertinents, parcours UI concerné. |
| Données, comptes, synchronisation, achats, code partagé ou configuration de build | Suites impactées plus larges, cas d'échec et vérifications natives adaptées. |

## Éviter les répétitions

Choisir une commande de tests ciblés adaptée, sans cumuler systématiquement
`test:file`, `test:related`, `test:changed` et la suite complète. Réutiliser les
tests existants avant d'en ajouter ; tester un résultat observable, pas recopier
l'implémentation dans les assertions.

Après un passage réussi, relancer seulement ce qu'une modification pertinente,
un changement de dépendance/configuration, un échec ou un risque restant remet
en question. Conserver la révision et la portée des preuves. Une correction du
rapport ne demande pas de rejouer les tests du code inchangé.

Conserver le rapport canonique, source/build/device, verdict, commande exacte et
les logs/captures utiles au diagnostic. Les sorties restent immuables et les anciens
rouges restent distincts ; aucune duplication complète des médias ni nouvelle
vérification de tous leurs hashes à chaque statut/relecture. Référencer les pièces
existantes après le contrôle canonique ; revérifier lors d'un transfert d'octets,
d'un changement d'inputs, d'un soupçon de corruption ou d'un contrôle Release requis.
Cette règle supprime les répétitions ad hoc, pas les gardes existantes du runner.

Regrouper les corrections locales et leur relecture avant de demander la fusion
lorsque c'est possible. Le hook ne lance aucune suite ; la validation locale
avant chaque push conserve son coût et réutilise ses preuves encore valides.
`npm run verify:pr` reste exigé sur le dernier commit de la PR : cette règle
n'autorise ni le contournement du hook ni une modification implicite des
contrôles (`verify-local.config.mjs`) ou du pipeline.

## Prouver avant de pousser

Chaque push lance le hook `.githooks/pre-push`, installé par `npm ci`/`npm install`.
Il dure quelques secondes et ne lance aucune suite : fichiers interdits (`.env`,
clés), secrets et taille des fichiers envoyés, puis il affiche la preuve de
l'arbre poussé. Vers `master`, il refuse le push si cette preuve est absente,
échouée, incomplète, ou si un contrôle est resté ouvert sur ce commit ; vers une
autre branche, une preuve absente est seulement signalée. Une suppression de branche ou
un push sans nouveau commit ne lance rien. Les agents n'utilisent jamais
`git push --no-verify`.

Avant chaque push, l'auteur lance, sur le commit à pousser (s'il échoue, il ne
pousse pas) :

```sh
git fetch origin master
npm run verify:pr
```

Le contrôle porte sur une copie isolée du commit (`git worktree`, avec les
`node_modules` du checkout principal liés) : le travail non committé n'est ni
vérifié ni déplacé, et aucun arbre propre n'est exigé. Chaque contrôle ne tourne
que si le commit change un fichier qu'il lit depuis `origin/master` : `typecheck:app`,
`typecheck:tests`, `lint`, `lint:scripts`, les tests Jest liés au diff depuis le
merge-base (`test:changed`, y compris pour une PR empilée), les contrats statiques
Supabase et Edge, ainsi que les tests du moteur, des gardes de publication et des
lanceurs (une PR qui ne touche ni cet outillage, ni la version de Node, ni les
paquets, ni la configuration ne le reteste pas, même dans un clone neuf). Seuls l'hygiène du dépôt et les droits des migrations tournent à
chaque fois (une à deux secondes). Selon les chemins changés, il ajoute
`docs:build` et `docs:check` (site : `docs-src/`, `data/`, `scripts/`, fichiers
de paquet), les contrats CI/benchmark (`.circleci/` et outils d’installation E2E), Meditation
(`apps/meditation` et fichiers partagés) et les Edge Functions sous Deno
(`supabase/functions`, `supabase/lib`, `supabase/migrations`).
La liste exacte est dans `verify-local.config.mjs`. Les contrôles indépendants
(moteur, gardes, types, lint, contrats) passent en une seule étape parallèle.
Elle inclut les tests qui vérifient la sélection des parcours, leur exécution et
les règles de réutilisation. Jest, Meditation, Edge, le site et les parcours
web suivent un par un. Un diff
limité aux tests unitaires sous les dossiers de l'application ne lance aucun
parcours web, et un commit documentaire qui suit réutilise les parcours déjà
passés sur la même base.

Le premier contrôle, `node-runtime`, vérifie que `verify:pr` tourne sous la
version de Node de `.nvmrc` : sinon il échoue dès que la copie isolée est prête
et aucun autre contrôle ne tourne. Relancer la même commande sous la bonne version
(`mise exec -- npm run verify:pr`). Les parcours web refusent toute autre version,
et chaque résultat est lié à la version qui l'a produit : avant ce contrôle, une
preuve lancée sous une autre version faisait tout le reste puis sortait
`incomplete`, et la relance ne réutilisait rien.

Les parcours web sont le poste le plus long. La porte (`tools/e2e/pr-gate.mjs`)
les joue ainsi :

- les passages d'un même contrôle se chevauchent : le passage Dreamer en anglais,
  qui porte la plupart des parcours, tourne à côté des autres (français, allemand,
  feuilles désactivées, Lucid, Meditation), qui se suivent ; chacun a son Metro
  sur un port libre ;
- les parcours d'un même fichier tournent côte à côte, chacun dans son contexte
  de navigateur ;
- le nombre total de workers suit les cœurs libres de la machine au lancement :
  du nombre d'avant (la moitié des cœurs, 8 au plus) à 12, un par cœur libre. Un parcours privé de processeur
  échoue sur les séquences minutées de l'application, d'où ce plafond ;
- un passage rouge n'arrête plus les suivants : une seule relance nomme tous les
  parcours rouges ;
- un parcours déjà réussi sur les mêmes entrées n'est pas rejoué. Ses entrées
  sont tous les fichiers suivis du commit, sauf les documents, le backend local
  de développement et les autres fichiers de parcours, plus son produit, sa
  langue et l'état des feuilles. Après un parcours rouge corrigé dans son
  fichier, ou un rouge intermittent, la relance ne joue que ce parcours ; une
  correction dans l'application rejoue tous les parcours sélectionnés. La
  console donne le compte (« N parcours déjà réussi sur les mêmes entrées »).
  Seul un parcours que la qualification du lanceur a accepté est retenu.
  `verify:release` ne réutilise et n'enregistre aucun parcours.

La preuve est liée à l'arbre vérifié et écrite dans
`$(git rev-parse --git-common-dir)/verify-proofs/`. Un contrôle déjà réussi sur
les mêmes entrées est réutilisé : une correction documentaire ne rejoue ni les
types ni le lint (leurs entrées ignorent le Markdown, `doc_web_interne/`,
`marketing/` et `specs/`), et un second `verify:pr` sur le même arbre ne rejoue
rien. Un contrôle spécialisé impossible sur la machine (Deno absent, par
exemple) rend la preuve `incomplete` : installer ce qui manque et le lancer en
local là où tourne `verify:pr`. `--external` n'est plus accepté pour ce qui
s'installe sur la machine (Deno, outils de test navigateur) : seul `e2e-backend`,
lié au système d'exploitation, peut encore venir d'une autre machine avec
`--external e2e-backend="owner-machine: <hôte> <note> on <SHA>"` ; tant que la preuve est `incomplete`, ne pas pousser et
le signaler comme bloquant
([règle commune](regle-commune-livraison.md)).

Une PR empilée peut être vérifiée d'avance contre sa PR parente, pendant que
celle-ci attend sa revue : `npm run verify:pr -- --base <commit parent>`. Le
diff et les contrôles qui choisissent leur travail dans le diff (`lint`,
`test:changed`, parcours web, fumée) partent alors du parent, et non de
`origin/master`. Ce passage n'est jamais la preuve du commit : il n'écrit qu'un
fichier `<arbre>.pr-stacked.<sha>.json`, que le hook, `status`, `proof-block`,
`verify:pr:status` et les gardes de publication ignorent. Un échec de ce passage
laisse le contrôle ouvert sur le commit, mais une réussite ne referme jamais un
contrôle ouvert : seul un `verify:pr` par défaut le referme. La sonde de
disponibilité des parcours juge le même intervalle que le contrôle (le commit
vérifié depuis son merge-base), pas le HEAD du checkout. Une fois le parent
fusionné (squash ou commit de fusion) et la PR rebasée, `git fetch origin master`
puis `npm run verify:pr` écrit la vraie preuve en réutilisant chaque contrôle
(« 0 run, N reused ») : un contrôle lié au diff retient l'arbre du merge-base,
pas son commit, donc il n'est réutilisé que si `origin/master` porte exactement
l'arbre du parent. Si `master` a reçu autre chose entre-temps, ces contrôles
tournent à nouveau. `--base` n'est accepté que parce que la configuration
déclare `stackedBase: true` : tout nouveau contrôle `perBase` doit prendre son
diff depuis `VERIFY_LOCAL_MERGE_BASE`.

Ce contrôle qualifie une PR, pas une publication. Une publication, une branche
`release` ou `release/*` et un tag exigent `npm run verify:release` sur le SHA
exact, décrit dans le [guide CircleCI](circleci-migration.md#validation-complète-locale).

Ce contrôle remplace une sélection finale manuelle ; ne pas lui ajouter
systématiquement `test:file`, `test:related` et la suite entière. Pendant le
développement, les vérifications du tableau restent proportionnées. Un module
partagé de traductions peut sélectionner beaucoup de tests, car ses
consommateurs sont réellement nombreux. Les vérifications sur appareil restent
celles que demandent les surfaces modifiées.

Pendant le développement, `npm run test:changed` utilise le merge-base avec la
référence **locale** `origin/master`. `JEST_CHANGED_SINCE=HEAD npm run test:changed`
reste disponible pour un delta non committé : un résultat sans tests après un
commit ne prouve rien sur la PR. CircleCI ne lance plus de tests applicatifs.

## Après le push : vérifier la bonne révision

Regrouper les corrections et vérifier les changements de dernière minute avant
un push. Quand plusieurs tâches travaillent sur une même branche, garder un
responsable de l'intégration et signaler les nouveaux commits.

1. Remplir dans la PR le commit vérifié et le résultat de `npm run verify:pr`
   (`node scripts/verify-local.mjs proof-block` les affiche), puis noter les
   preuves encore manquantes (natif, appareil). Push et PR ne déclenchent pas CircleCI.
2. Traiter les commentaires de revue par de nouveaux commits, puis relancer
   `npm run verify:pr` sur la nouvelle tête avant de la pousser et mettre à
   jour le commit vérifié et le résultat.
3. Avant de pousser une mise à jour, `git fetch origin master`. Si `master` a bougé depuis la
   preuve, fusionner `origin/master` dans la branche, relancer
   `npm run verify:pr` (seuls les contrôles dont les entrées ont changé
   tournent) avant de pousser, et mettre à jour le commit vérifié et le
   résultat.
4. Sur demande explicite de thanh, l'agent peut fusionner en squash, sans
   relecture ni intervention imposée du CTO, quand la PR n'est plus en brouillon, que le
   commit vérifié est la tête de la PR
   (`gh pr view <PR> --json headRefOid,mergeable`), sans fil ouvert ni conflit.
   `gh pr merge <PR> --squash --match-head-commit <SHA vérifié>` évite une
   fusion après un push concurrent. Une nouvelle tête nécessite son propre
   verdict.

La sélection des contrôles reste celle de `verify-local.config.mjs` ; les anciens
jobs site/Noctalia ne sont plus exécutés par CircleCI. Le
[guide local et benchmark](circleci-migration.md) décrit la couverture conservée.

## Tests asynchrones et contrats de copie

Attendre une interaction asynchrone dans `act` ou avec l'outil asynchrone de la
bibliothèque. Résoudre les promesses contrôlées par un test dans un `act` attendu
avant de vérifier l'état final. `waitFor` reste utile pour un résultat observable ;
un timeout plus long n'est pas une réparation d'une mise à jour React non attendue.

Les contrats de copie protègent une intention produit (rêve enregistré, étape
facultative, absence d'envoi implicite), pas la présence obligatoire d'une ancienne
formulation. Vérifier les tests consommateurs lorsqu'une traduction partagée change.
Les fixtures Git temporaires désactivent la maintenance automatique pour ne pas
laisser d'écritures en arrière-plan pendant leur nettoyage.

## Revue et preuve native

### Revue ciblée et convergente

Une implémentation substantielle demande une revue indépendante. Une correction
mineure issue de cette revue se vérifie sur son delta ; elle ne déclenche pas
systématiquement une nouvelle revue complète. Une simple édition documentaire
se satisfait d'une relecture et d'un contrôle du diff.

1. L'auteur termine une tranche cohérente, relit son diff et simplifie ce qu'il
   vient d'ajouter : code mort, doublon réel, abstraction sans consommateur utile.
   Les refactorings voisins et préférences de style ne deviennent pas des
   prérequis de cette livraison.
2. Fournir à un relecteur distinct l'objectif, la base et le SHA relu, les
   surfaces touchées et le reçu `verify:pr` disponible, avec le parcours
   TesterArmy pertinent et son artefact canonique. Une preuve manquante reste
   nommée ; ne pas présenter un check statique comme un parcours exécuté.
3. Le relecteur vérifie le comportement demandé, ses consommateurs affectés et
   les risques concrets du diff. Chaque défaut signale emplacement, scénario,
   résultat attendu/observé et conséquence. Une reproduction ou un raisonnement
   précis dans le code est nécessaire ; une hypothèse non vérifiée reste une
   question, pas un défaut certain.
4. Regrouper les constats en une passe : défauts bloquants pour le comportement
   demandé, puis suggestions facultatives. Les données, comptes, achats, sync,
   contrats partagés et builds méritent une attention explicite lorsqu'ils sont
   touchés. Un second spécialiste intervient seulement pour un risque nommé que
   la première revue ne peut résoudre, pas pour refaire la même lecture.
5. Corriger les défauts retenus ensemble, puis rejouer les parcours invalidés et
   relire le delta ainsi que ses interactions. Une nouvelle revue complète se
   justifie par un changement de portée ou de risque. Un nouveau défaut concret
   découvert dans ce delta reste à traiter ; une suggestion facultative ne
   relance pas une boucle de correction.

Le reçu local et les E2E restent complémentaires. `verify:pr` conserve tous ses
contrôles et sa sélection ; il ne lance pas automatiquement chaque parcours
fonctionnel. Pendant l'itération, choisir le produit et le scénario touchés via
les lanceurs existants dans [tools/e2e/README.md](../../tools/e2e/README.md), puis
élargir aux consommateurs lorsque le code est partagé. Une sélection filtrée
ne devient jamais la campagne complète exigée pour une qualification Release.
Les étapes déterministes ne demandent ni modèle ni replay payant.

Dans la PR, garder un seul résumé du risque et de la preuve : révision, commande,
résultat, artefact et limites. Un résultat `skipped`, bloqué, ou une preuve d'une
autre plateforme reste explicite. Les traces privées restent hors Git. Réutiliser
les rapports produits par les runners, sans nouveau collecteur ni checklist qui
duplique leurs gardes. Toute nouvelle tête passe `verify:pr` avant son push ;
laisser le moteur décider quelles preuves restent réutilisables.

La revue se termine lorsque les constats bloquants sont résolus et vérifiés, ou
explicitement contestés avec leur preuve et arbitrés dans la PR. Les suggestions
restantes n'empêchent pas de demander la fusion ; elles ne deviennent pas
automatiquement de nouvelles tâches. Les règles de fusion et publication restent
celles de la [livraison](regle-commune-livraison.md).

CircleCI garde seulement un benchmark manuel ciblé des installations E2E/Chromium,
sans suite de validation. Une absence de run distant ne
se remplace pas par une répétition locale de toute l'armée ; conserver les gates
locaux et les limites de la preuve. Après une fusion autorisée, contrôler le
résultat intégré sur les surfaces affectées et conserver son identité ; une
publication continue d'exiger ses commandes et son autorisation propres.

### Preuve native

Par exemple, remplacer une liste par une FlatList justifie des tests ciblés de
montage, d'édition et de suppression ainsi qu'un parcours natif pertinent. Changer
ensuite une phrase du rapport demande de vérifier la phrase contre sa preuve,
pas de relancer toute la suite mobile.

Les tests locaux, la QA sur émulateur/appareil, une pipeline CI manuelle et la
livraison restent des preuves distinctes. Un test avec fixture mémoire ne valide pas la persistance.
Une capture de l'éditeur ne prouve pas une sauvegarde. Une preuve native absente
reste à qualifier ; multiplier les tests unitaires ne la remplace pas.

Pour TalkBack sur Motorola, utiliser le [protocole court de qualification](qualification-talkback.md) : pilote de la méthode avant la recette, preuve gestuelle distincte du clavier, puis restauration vérifiée.
