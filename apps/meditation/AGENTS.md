# AGENTS.md — Noctalia Meditation

La [spécification](../../specs/noctalia-meditation.md) fait foi sur le périmètre, les
écrans et les décisions d'architecture ; le
[contrat de marque](../../specs/noctalia-brand-contract.md) sur les responsabilités
produit. Les règles du [guide parent](../../AGENTS.md) s'appliquent ici. Les commandes
se lancent depuis `apps/meditation` (`package.json`).

## Le produit

Méditation guidée, respiration, univers et progression douce : choisir une intention,
écouter ou reprendre une séance, terminer calmement.

- **Pas de compte, pas de backend applicatif.** Tout l'état est local.
- **Les abonnements sont désactivés par défaut** (`lib/env.ts`). Les achats uniques
  d'univers restent distincts : aucune modification ne réactive implicitement un
  abonnement ni ne déduit un droit commercial du compte d'une autre app.

## Ce que le lint ne voit pas

`npm run lint` refuse déjà une couleur écrite hors des tokens, `text-champagne`, une
classe de couleur sur `Text`, `process.env` hors de `lib/env.ts`, `expo-audio` hors du
service audio, une icône hors d'`IconSymbol`, un écouteur `Appearance`, les presets de
layout de Reanimated et une boucle qui ignore `useReducedMotion()` ; son message dit
quoi écrire à la place. Restent à votre jugement :

1. **Classes Uniwind d'abord.** `StyleSheet` / `style={}` seulement pour ce que Tailwind
   n'exprime pas : SVG, stops de dégradé, valeurs animées par Reanimated, `zIndex` de
   compositing.
2. **Tokens.** Ils vivent dans `global.css` et `constants/theme.ts` (valeurs brutes pour
   SVG et dégradés). Les blocs de palette, navigation et atmosphère dérivent de
   `../../shared/design/noctaliaPalette.ts` : lancer `npm run uniwind:types` à la racine,
   puis `npx uniwind generate-artifacts --css ./global.css --dts ./uniwind-types.d.ts`
   ici. Ne pas modifier ces blocs générés à la main.
3. **Thème d'une surface.** L'accueil initial et tout l'onboarding restent nocturnes ;
   les pages de pratique suivent l'apparence de leur univers. Pour imposer celle d'une
   surface, utiliser `ThemeScope` : il synchronise Uniwind, `useTheme()` et l'atmosphère
   (un `ScopedTheme` seul ne suffit pas si le fond ou les props natives lisent
   `useTheme()`). Les pages annexes (réglages, enregistrées, accès) utilisent
   `WorldPage` et suivent l'univers sélectionné ; ne pas réintroduire une bascule
   clair/sombre indépendante.
4. **Le souffle est unique.** Une seule animation pour toute l'app, dans
   `BreathProvider`. Une surface qui respire lit `useBreath()` et ne démarre jamais sa
   propre boucle, sinon les rythmes dérivent. Une plage d'opacité animée plafonne à 1.
5. **Le verre vient des tokens, le flou est rare.** `bg-ink-card` et `bg-ink-panel` sont
   translucides et échantillonnent le décor de `NightBackground` ou `WorldScene` : ne
   jamais les repasser en opaque. Le vrai `BlurView` reste réservé au chrome qui flotte
   au-dessus d'un contenu qui bouge : la pilule d'onglets, et un `GlassCard` par écran au
   maximum, jamais dans une liste qui défile. Le fond reste plus profond que les cartes.
6. **Une icône ne ment pas.** Le vocabulaire est celui des SF Symbols ; vérifier que la
   correspondance Material de `MAPPING` dit la même chose (`replay-10` sur un bouton qui
   saute 15 s est un défaut).

## Vérifier

La [validation proportionnée](../../doc_web_interne/docs/validation-proportionnee.md) du
dépôt parent s'applique ; les changements audio, achats ou stockage demandent leurs cas
d'échec. Les parcours sont dans TesterArmy ([guide](../../tools/e2e/README.md)) :
`npm run test:testerarmy` pour le web (preuve visuelle et routage seulement),
`E2E_DEVICE=<appareil> npm run test:testerarmy:mobile -- android` (ou `ios`) pour un
build Release installé ; les tests natifs effacent l'état de cette app sur le simulateur
dédié. `npm run agent-device:inspect -- android` (ou `ios`) sert à l'inspection, sous le
même verrou ; une capture d'inspection ne qualifie ni l'audio ni un parcours. Le CLI
Expo expérimental est décrit dans [tools/expo-agent](../../tools/expo-agent/README.md).
