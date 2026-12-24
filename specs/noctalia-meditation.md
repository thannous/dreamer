# Noctalia Meditation — contrat produit

L’application aide à préparer le repos sur iOS et Android. La personne choisit
une intention, écoute ou reprend une séance disponible et termine calmement.
La recommandation précède la découverte des univers. Rien ne démarre à sa place.
Le [contrat de marque](noctalia-brand-contract.md) rapproche les trois produits.
Le [découpage initial inspiré de Zen](https://github.com/thannous/dreamer/blob/23a1e4f5cec3bc9f007155bb634b568cf1e9fe69/specs/noctalia-meditation.md#L151-L208)
est un relevé historique.

## Périmètre

La première pratique avec les textes et les ambiances intégrés doit fonctionner
en mode avion. Les séances, rythmes, minuteurs et ambiances sont gratuits.
Le profil, les favoris et la progression restent sur l’appareil. Les comptes,
la synchronisation entre appareils, les abonnements, les fonctions sociales,
les montres et la distribution web restent hors périmètre.
Une version future pourrait revoir les comptes si la rétention
justifie un besoin de synchronisation, d’identité commune ou d’achat multiplateforme.

Le seul modèle commercial retenu est l’achat unique d’univers. Les ventes
restent désactivées en production en attendant une décision distincte.
Une offre indisponible ne retire jamais un droit connu. Un droit inconnu
doit rester visible comme tel.

[Profil de production](../scripts/spec-contracts.test.mjs) ·
[Accès gratuit](../apps/meditation/tests/worlds/WorldFreeLaunch.test.tsx) ·
[Fiabilité des droits](../apps/meditation/tests/context/WorldPurchaseContextReliability.test.tsx) ·
[Déclarations proposées](../apps/meditation/store/privacy.md)

## Extension après la v1

La v1 excluait les programmes sur plusieurs jours. Cette extension en ajoute
trois au catalogue et enrichit le lecteur. Les mesures de la v1 restent
attachées aux versions archivées. La publication sur les stores demande une
qualification distincte.

### Lire ou écouter

Le [catalogue](../apps/meditation/content/sessions.ts) conserve **24 séances**
de 5 à 20 minutes. Pour 12 d’entre elles, de courtes indications apparaissent
au rythme du lecteur. Deux histoires du soir de 5 minutes chacune complètent
le catalogue. *Le courrier des arbres* et *La barque de papier* se lisent en
cinq chapitres. Les [textes synchronisés](../apps/meditation/content/narration.ts)
sont disponibles dans les six langues.

La personne peut demander au téléphone de lire les textes. La
[synthèse vocale](../apps/meditation/lib/narration.ts) dépend des voix
disponibles dans la langue choisie et peut nécessiter une connexion.
L’application ne contient aucune narration enregistrée en studio. Le texte
reste accessible si la voix est indisponible. Lorsque le lecteur passe en
arrière-plan, la [lecture à voix haute](../apps/meditation/hooks/useNarration.ts)
s’arrête et son retour exige une nouvelle demande.

### Suivre un programme

Les [trois programmes](../apps/meditation/content/programs.ts) de sept jours
portent sur le sommeil, le calme et l’attention. Chaque étape propose un
geste court, puis une séance du catalogue. On peut parcourir les sept étapes
avant de commencer. Une inscription locale active le suivi. Changer de
programme suspend le précédent et conserve les étapes déjà accomplies.

La [progression](../apps/meditation/lib/programs.ts) suit les pratiques
terminées dans l’ordre prévu. Pour valider une étape, il faut avoir écouté
au moins 90 % de la séance attendue. Une ancienne écoute, une écoute
terminée pendant une pause ou un saut à la fin de la piste ne valide rien.
Une seule étape compte par date locale, tous programmes confondus. Un jour
sans pratique laisse la progression intacte. L’effacement des données locales
supprime aussi les inscriptions et leurs dates de pratique.

### Entrer dans le lieu

Un univers est l’endroit où la personne se projette pour méditer. Constellation
est le premier construit ainsi : le [lac](../apps/meditation/components/place/Place.tsx)
remplit l’écran de l’accueil à la fin de la séance. L’eau, la brume et les
étoiles suivent le souffle, le paysage répond à l’inclinaison du téléphone et la
lune traverse le ciel pendant la pratique. Le [son](../apps/meditation/scripts/place/compose_lake_sound.py)
est en stéréo et ne change pas d’une séance à l’autre. L’image propre à une
séance reste dans les listes et sur sa page.

Pendant l’écoute, les commandes s’effacent après cinq secondes et reviennent au
toucher. Elles restent affichées en pause et avec un lecteur d’écran. Le tableau
est immobile si les animations sont réduites ou les fonds animés désactivés.

### Composer une ambiance

Les six univers s’appuient sur [17 ambiances en boucle](../apps/meditation/content/worldSounds.ts)
intégrées à l’application. On peut combiner deux sons et régler leur volume
séparément. Le minuteur libre permet de choisir une durée de **1 à 60 minutes**,
y compris en silence. Pour une durée de 10 minutes ou plus, les niveaux
[varient lentement](../apps/meditation/lib/audio.ts) après les 30 premières
secondes d’écoute. Déplacer le curseur ne fait pas sauter le volume.

## 5. Design system Noctalia

Le souffle partagé, le silence progressif et le grain donnent leur rythme
aux écrans. Les gestes font revenir les commandes sans les activer. La
réduction du mouvement repose les surfaces à mi-course et conserve les
repères de phase. Le verre reste un accent pour préserver la hiérarchie.

### 5.3 Typographie

Fraunces accompagne les titres, chiffres et phases du souffle. Outfit,
retenue le 20 octobre 2026, porte les libellés et la navigation. Lora met
en valeur les intentions et les citations. L’[échelle commune](../shared/design/typeScale.ts)
s’applique aux deux thèmes.

### 5.4 Formes et atmosphère

L’atmosphère enveloppe la séance et s’efface derrière les listes.
Les formes et espacements sont définis dans les [styles](../apps/meditation/global.css).

### 5.5 Mapping Uniwind

[Décision de migration](adr-001-nativewind-vs-uniwind.md) ·
[Palette](../shared/design/noctaliaPalette.ts) ·
[Correspondances par app](../scripts/check-brand-tokens.js) ·
[Contraintes de contraste et de mouvement](../apps/meditation/eslint.config.js)

## Qualification

La lecture doit survivre au verrouillage de l’écran et reprendre à la bonne
position. Les commandes gardent des cibles de 44 points au minimum et le
texte doit rester lisible à 200 %. Les annonces de phase sont à contrôler avec
VoiceOver et TalkBack. Les vidéos de fond restent muettes, facultatives et
décoratives.

Les objectifs sont un démarrage à froid en moins de deux secondes sur Android
milieu de gamme et un passage à la lecture en moins de 400 ms. La cible de
téléchargement est de 60 Mo maximum sur iOS et 50 Mo sur Android.
La mesure sur appareil, les poids des stores et les achats ou restaurations
réels demandent leurs propres preuves.

[Lecture](../apps/meditation/tests/context/PlayerContext.test.tsx) ·
[Programmes](../apps/meditation/tests/programs) ·
[Mixage](../apps/meditation/tests/lib/audio.test.ts) ·
[Respiration](../apps/meditation/tests/lib/breathing.test.ts) ·
[Séries](../apps/meditation/tests/lib/streak.test.ts) ·
[Accessibilité](../apps/meditation/tests/a11y) ·
[Parcours mobiles](../tools/e2e/tests/meditation.mobile.e2e.ts)

### Archives de la v1

Le [bilan des tests](https://github.com/thannous/dreamer/blob/23a1e4f5cec3bc9f007155bb634b568cf1e9fe69/specs/noctalia-meditation.md#L609-L627) conserve les mesures de phase L4,
le relevé de traduction L8, les 87 tests ciblés et les limites des vérifications
sur appareil. Le résultat de typecheck et de lint y est lié à `49fa2cb8`.
Les [mesures des médias](https://github.com/thannous/dreamer/blob/23a1e4f5cec3bc9f007155bb634b568cf1e9fe69/specs/noctalia-meditation.md#L415-L425),
l’[inventaire des visuels](https://github.com/thannous/dreamer/blob/23a1e4f5cec3bc9f007155bb634b568cf1e9fe69/specs/noctalia-meditation.md#L532-L544)
et les [décisions de livraison](https://github.com/thannous/dreamer/blob/23a1e4f5cec3bc9f007155bb634b568cf1e9fe69/specs/noctalia-meditation.md#L570-L607)
restent attachés à leur version.
