# Noctalia Meditation — Spécification produit & technique

**Version :** 1.0 · **Statut :** implémentation locale ; qualification native et stores à compléter
**Source de vérité :** code de `apps/meditation/`. Le template Zen est une origine historique, pas un contrat de parité.
**Objectif :** préparer le repos par une pratique simple et une écoute fiable, dans une application autonome. Voir le [contrat de marque](noctalia-brand-contract.md) (TI-558) pour la matrice des capacités et niveaux de preuve. Les inventaires historiques ci-dessous ne prouvent pas une publication native.

---

## 1. Contexte

Noctalia est aujourd'hui une application de journal de rêves (Expo SDK 58 / Supabase / RevenueCat, 6 langues). `Noctalia Meditation` est une **seconde application mobile de la marque**, autonome (bundle id, store listing, build et cycle de release distincts), qui partage l'identité visuelle, le ton et le positionnement éditorial. **Aucun compte, aucun backend applicatif en v1** (cf. §10).

Positionnement : Noctalia (rêve, nuit, interprétation) → Noctalia Meditation (préparation au sommeil, respiration, méditation guidée). Le pont produit est explicite : *on médite le soir, on rêve la nuit, on journalise au matin*.

### 1.1 Principe directeur

> **Choisir une intention, écouter ou reprendre une séance disponible, terminer calmement.**

L'accueil personnalisé, les univers et la progression existants répondent à ce parcours. Ils se découvrent progressivement, sans obligation de reproduire les écrans d'un template. Les tokens et le ton Noctalia établissent la parenté de marque sans imposer les écrans ou la tarification du Journal.

---

## 2. Stack technique (imposée)

| Élément | Version | Note |
|---|---|---|
| Expo SDK | `~58.0.26` | Expo Router, New Architecture activée |
| React Native | `0.88.1` | |
| React | `19.3.0` | |
| TypeScript | `~6.0.3` | mode `strict` |
| Uniwind | `^1.13.2` | styling utility-first, CSS-first (cf. ADR-001) |
| Tailwind CSS | `^4.1.0` | requis par Uniwind, configuration CSS-first |
| Expo Router | `~58.0.32` | routing par fichiers |
| react-native-reanimated | `4.7.1` | animations respiration + player |
| react-native-gesture-handler | `~3.3.0` | |
| react-native-safe-area-context | `~5.11.1` | |
| react-native-screens | `~4.30.1` | |
| expo-audio | `~58.0.11` | lecture des sessions + boucles ambiantes |
| expo-video | `~58.0.13` | fonds vidéo embarqués |
| expo-linear-gradient | `~58.0.3` | |
| expo-blur | `~58.0.5` | surfaces verre |
| expo-image | `~58.0.18` | artworks, avec cache disque |
| react-native-svg | `15.16.0` | fond atmosphérique, anneaux de respiration |
| expo-haptics | `~58.0.7` | retours de respiration |
| expo-font | `~58.0.9` + `@expo-google-fonts/{fraunces,outfit,lora}` | |
| expo-localization | `~58.0.5` | détection de langue |
| @react-native-async-storage/async-storage | `2.2.0` | persistance locale |
| expo-file-system | `~58.0.14` | fichiers locaux ; aucun cache audio distant |
| expo-notifications | `~58.1.9` | rappel de pratique quotidien |
| expo-image-picker | `~58.0.10` | photo de profil |
| react-native-purchases | `^10.7.1` | RevenueCat, achats uniques d’univers (ventes désactivées, cf. §11) |
| Jest + jest-expo | Jest `^30.2.0` / jest-expo `~58.0.15` | tests unitaires |
| TesterArmy (`tools/e2e/`) | `e2e` 0.25.0, web 0.17.0, mobile 0.12.9 | E2E web et natif (Android, iOS Simulator) |

Plateformes : **iOS et Android**. Web non ciblé en v1 (le bundle doit néanmoins builder sans erreur).

### 2.1 Différence majeure avec le repo Noctalia actuel

Les apps partagent `constants/noctaliaPalette.ts`. **Noctalia Meditation utilise Uniwind** : les mêmes tokens sont exposés en CSS-first dans `global.css` (cf. §5.5), sans `tailwind.config.js` ni `babel.config.js`. Aucun `StyleSheet.create` sauf cas justifié (animations Reanimated, styles calculés dynamiquement).

---

## 3. Structure du projet

**Monorepo** : l'application vit dans `apps/meditation/` du dépôt `dreamer`, à côté de l'app journal qui reste à la racine (la déplacer dans `apps/journal/` serait une restructuration à part entière, à faire un jour, pas maintenant).

Deux projets Expo dans un même dépôt demandent trois garde-fous, tous en place :
le `tsconfig.json` de la racine exclut `apps/**` ; le `metro.config.js` de la racine ajoute `apps/meditation` à sa `blockList`, sans quoi les deux arbres `node_modules` entrent en collision dans la haste map ; et `jest`/`lint` de la racine listent leurs dossiers explicitement, donc ne voient pas le second projet. Chaque app garde ses propres dépendances et ses propres commandes.

```
apps/meditation/
├── app/                              # Expo Router
│   ├── _layout.tsx                   # providers + fonts + splash
│   ├── index.tsx                     # routeur de démarrage (redirection)
│   ├── welcome.tsx
│   ├── (onboarding)/
│   │   ├── _layout.tsx
│   │   ├── goals.tsx
│   │   ├── experience.tsx
│   │   ├── intention.tsx
│   │   ├── breath-intro.tsx
│   │   └── reminder.tsx
│   ├── (auth)/
│   │   ├── sign-in.tsx
│   │   └── email.tsx
│   ├── (drawer)/                     # tiroir latéral englobant les onglets
│   │   ├── _layout.tsx
│   │   └── (tabs)/
│   │       ├── _layout.tsx
│   │       ├── index.tsx             # Accueil
│   │       ├── breathe.tsx
│   │       ├── search.tsx
│   │       └── profile.tsx
│   ├── session/[id].tsx
│   ├── player/[id].tsx               # modal plein écran
│   ├── breathe/[pattern].tsx         # exercice animé plein écran
│   ├── category/[slug].tsx
│   ├── favorites.tsx
│   ├── session-complete.tsx          # modal de fin de session
│   ├── world/[id].tsx                # aperçu et flux d’achat conservé
│   ├── journey.tsx                   # parcours éditorial
│   ├── history.tsx                   # historique local
│   ├── paywall.tsx                   # redirection vers l’accueil (cf. §11)
│   └── settings/
│       ├── index.tsx
│       ├── account.tsx
│       ├── language.tsx
│       ├── reminders.tsx
│       ├── help.tsx
│       └── legal.tsx
├── components/
│   ├── atmosphere/                   # NightBackground, StarField, GlowOrb, AuroraVeil
│   ├── ui/                           # Button, Card, GlassCard, Chip, Sheet, Slider, Toggle…
│   ├── home/                         # TodayCard, QuickSessionRow, StreakBadge, GreetingHeader
│   ├── session/                      # SessionCard, SessionList, BenefitList
│   ├── player/                       # PlayerArtwork, PlayerControls, ProgressScrubber, TimerSheet
│   ├── breathe/                      # BreathRing, BreathPhaseLabel, PatternCard, BreathTimer
│   ├── profile/                      # StatTile, StreakCalendar, AvatarPicker
│   └── paywall/                      # PlanCard, BenefitRow, RestoreLink
├── constants/
│   ├── theme.ts                      # tokens dérivés de constants/noctaliaPalette.ts à la racine
│   ├── typography.ts
│   └── motion.ts                     # durées/courbes d'animation
├── content/
│   ├── sessions.ts                   # catalogue statique typé
│   ├── categories.ts
│   ├── worldSounds.ts                # personnalité sonore locale des 6 univers
│   └── breathing.ts                  # 4 patterns
├── context/                          # ThemeProvider, AuthProvider, PlayerProvider,
│                                     # SubscriptionProvider, LanguageProvider, LibraryProvider
├── hooks/                            # useAudioPlayer, useBreathEngine, useStreak,
│                                     # useFavorites, useSessionProgress, useTranslation
├── lib/                              # env.ts, storage.ts, i18n/, analytics.ts, types.ts, format.ts
├── services/                         # audioService, storageService,
│                                     # purchaseService, notificationService (+ mocks/)
├── assets/
│   ├── audio/sessions/               # pistes .m4a
│   ├── audio/ambience/               # boucles d'ambiance
│   ├── video/                        # fonds vidéo (mp4, H.264, muet)
│   ├── session-artwork/              # séances et catégories, clair/sombre
│   └── worlds/                       # visuels d’univers
├── tests/
├── global.css
├── app.json
├── AGENTS.md                         # règles agents
└── package.json
```

---

## 4. Inventaire historique des écrans

Cette correspondance décrit le découpage initial. Les routes actuelles de `apps/meditation/app/` et les gardes de `lib/env.ts` font foi : les comptes et abonnements sont désactivés par défaut, l’accès aux univers suit le drapeau de vente (§11). Le tableau ne constitue pas une exigence de parité ni une offre commerciale active.

La galerie de Zen compte 23 captures, dont 4 variantes en thème sombre : **19 écrans uniques documentés**, complétés par les écrans de support (légal, fin de session, rappels) qui portent le total aux « 20+ screens » annoncés. Correspondance 1:1 ci-dessous — **24 entrées historiques**, pas un décompte des routes actuelles.

| # | Écran Zen | Route Noctalia Meditation | Contenu |
|---|---|---|---|
| 1 | Welcome — *find your inner calm* | `/welcome` | Fond vidéo/atmosphère, logo Noctalia, baseline, CTA « Commencer » ; pas de connexion avec les comptes désactivés |
| 2 | Onboarding — motivations | `/(onboarding)/goals` | Multi-sélection : Mieux dormir · Réduire le stress · Me concentrer · Gérer l'anxiété · Cultiver la gratitude · Préparer mes rêves |
| 3 | Onboarding — niveau | `/(onboarding)/experience` | Choix unique : Débutant · Occasionnel · Régulier |
| 4 | Onboarding — intention quotidienne | `/(onboarding)/intention` | Durée cible/jour : 5 · 10 · 15 · 20 min |
| 5 | *(ajout Noctalia, remplace rien)* rappel | `/(onboarding)/reminder` | Étape dédiée : opt-in notification + heure, distincte de l’intention et de l’introduction au souffle |
| 6 | Sign in (Apple / Google / email) | `/(auth)/sign-in` | Construit mais **désactivé en v1.0** par `EXPO_PUBLIC_ACCOUNTS_ENABLED=false` (cf. §10) |
| 7 | Saisie email | `/(auth)/email` | Idem : construit, inaccessible dans les builds store v1.0 |
| 8 | Home — parcours immersif | `/(drawer)/(tabs)/index` | Salutation contextuelle, progression hebdomadaire, index dépliable de 6 univers gratuits au lancement, pratique recommandée et rail « À suivre » |
| 9 | Breathe — patterns | `/(drawer)/(tabs)/breathe` | 4 cartes : Apaisant · Carré · 4-7-8 · Cohérence cardiaque |
| 10 | Search — catégories + bibliothèque | `/(drawer)/(tabs)/search` | Champ de recherche, grille de catégories, liste complète filtrable (durée, thème) |
| 11 | Profile — statistiques | `/(drawer)/(tabs)/profile` | Série en cours / record, sessions, minutes totales, calendrier de pratique, accès Favoris & Réglages |
| 12 | Session detail | `/session/[id]` | Artwork, titre, durée, univers sonore, description, liste de bénéfices, CTA lecture gratuit, favori |
| 13 | Full-screen player | `/player/[id]` | Artwork dégradé animé, scrubber, ±15 s, play/pause, vitesse, minuteur de fondu, AirPlay/Cast (iOS), fond vidéo optionnel |
| 14 | Breathing exercise animé | `/breathe/[pattern]` | Anneau respiratoire animé, phase (Inspire/Retiens/Expire/Pause), compte à rebours, haptique, ambiance sonore |
| 15 | Category — ex. Sommeil | `/category/[slug]` | En-tête illustré + liste des sessions de la catégorie |
| 16 | Favorites | `/favorites` | Sessions sauvegardées, état vide soigné |
| 17 | Accès aux univers | `/world/[id]` | Aperçu gratuit ; flux d’achat unique conservé (§11). `/paywall` redirige vers l’accueil |
| 18 | Settings + univers | `/settings` | Univers actif (retour au sélecteur de l'accueil), notifications, langue, compte, aide, légal, version |
| 19 | Profile settings + photo | `/settings/account` | Avatar (`expo-image-picker`), prénom, objectifs, effacement des données locales |
| 20 | Language selection | `/settings/language` | en · fr · es · de · it · pt |
| 21 | Help & FAQ | `/settings/help` | Accordéons FAQ + contact |
| 22 | *(support)* Légal | `/settings/legal` | CGU, confidentialité, licences |
| 23 | *(support)* Fin de session | `/session-complete` | Récap : durée, série mise à jour, CTA « Noter mon rêve » (deep link vers l'app Noctalia), « Terminer » |
| 24 | *(support)* Rappels | `/settings/reminders` | Activation, heure, jours |

> Les écrans 22–24 correspondent au « 20+ screens » annoncé par Zen (dont le décompte inclut les écrans de support non capturés dans la galerie).

### 4.1 Détail des écrans clés

**`/(drawer)/(tabs)/index` — Accueil**
- En-tête : salutation dépendant de l'heure (« Bonsoir » après 18 h) et description du monde actif.
- Progression hebdomadaire placée avant le choix du parcours.
- Index de six univers, replié par défaut : **Constellation**, **Aube intérieure**, **Forêt intérieure**, **Marée profonde**, **Sanctuaire lunaire** et **Temple des nuages**. Tous sont gratuits dans la configuration actuelle (§11).
- La pratique recommandée reste prioritaire ; « Changer d’univers » déplie l’index. L’aperçu `/world/[id]` permet de découvrir l’univers et de poursuivre la pratique.
- Aucun autoplay. Le changement de monde produit uniquement un retour de sélection bref, respecte Réduire les animations et conserve le souffle global comme signature.
- Un éventuel verrou commercial concerne uniquement l’**univers**, jamais la séance, le rythme, le minuteur ou l’audio.
- Rail « À suivre » séparé : il contient les prochaines séances, pas les mondes.

**`/player/[id]` — Lecteur**
- Artwork : dégradé Noctalia animé (Reanimated, cycle de 12 s) + halo or, ou fond vidéo si la session en déclare un.
- Contrôles : play/pause, −15 s / +15 s, scrubber avec temps écoulé/restant, volume ambiance, vitesse (0,75× / 1× / 1,25×), minuteur de fondu (5/10/15/30 min / fin de session).
- Lecture en arrière-plan + contrôles écran verrouillé (`UIBackgroundModes: audio`, `FOREGROUND_SERVICE` Android).
- Sortie : swipe-down → mini-player persistant au-dessus des onglets.
- Fin de piste → `/session-complete`.

**`/breathe/[pattern]` — Respiration**
- Anneau SVG dont le rayon est piloté par une `SharedValue` ; halo qui s'intensifie à l'inspiration.
- Phases affichées en Fraunces, minuterie globale configurable (1/3/5/10 min).
- Haptique légère à chaque changement de phase (désactivable).
- Ambiance sonore optionnelle en boucle.

---

## 5. Design system Noctalia

Source de vérité partagée : `constants/noctaliaPalette.ts` à la racine ; tokens dérivés dans `apps/meditation/global.css` et `apps/meditation/constants/theme.ts`.

### 5.1 Palette — thème sombre (par défaut)

| Token | Hex | Usage |
|---|---|---|
| `backgroundDark` | `#03040D` | fond d'écran nocturne |
| `backgroundCard` | `#0D0B1C` | surfaces de cartes |
| `backgroundSecondary` | `#192344` | panneaux, champs |
| `textPrimary` | `#FFF9EF` | titres, corps |
| `textSecondary` | `#B7AEC9` | texte secondaire |
| `textTertiary` | `#8E84A7` | libellés, inactifs |
| `accent` | `#D4A574` | **remplissages et filets uniquement** |
| `accentText` | `#EAD4B4` | texte/icônes accentués sur fond nuit |
| `accentDark` | `#9A6332` | états pressés, bordures fortes |
| `accentLight` | `#EAD4B4` | filets, surbrillance |
| `textOnAccentSurface` | `#3B2412` | texte sur CTA or |
| `divider` | `#514637` | hairlines |
| `navbarBg` | `#050510` | barre d'onglets |

### 5.2 Palette — thème clair

| Token | Hex |
|---|---|
| `backgroundDark` (fond) | `#FBFAF7` |
| `backgroundCard` | `#FFFDF8` |
| `backgroundSecondary` | `#F3EFE7` |
| `textPrimary` | `#2A2838` |
| `textSecondary` | `#6B6880` |
| `textTertiary` | `#6F6C84` |
| `accent` | `#D4A574` |
| `accentText` | `#9A6332` |
| `divider` | `#E4DDD2` |

**Règle non négociable :** `accent` (`#D4A574`) ne sert **jamais** de couleur de texte. Utiliser `accentText` (`#9A6332` en clair, `#EAD4B4` en sombre) — contraste WCAG AA garanti.

### 5.3 Typographie

| Rôle | Police | Graisses |
|---|---|---|
| Titres, chiffres de statistiques, phases de respiration | **Fraunces** | 400 / 500 / 600 / 700 |
| Corps, boutons, libellés, navigation | **Outfit** (comme le site ; remplace Space Grotesk, décision de Thanh du 20/10/2026) | 400 / 500 / 700 |
| Citations, intentions, textes d'ambiance | **Lora** (italique inclus) | 400 / 400i / 700 |

Échelle : `display 34/40`, `h1 28/34`, `h2 22/28`, `h3 18/24`, `body 16/24`, `bodySm 14/20`, `caption 12/16`, `overline 11/14` (tracking 1,3 px, capitales). Mêmes valeurs que Dreamer : `npm run brand:check` compare les deux apps.

### 5.4 Formes, ombres, atmosphère

- Rayons : `sm 8` · `md 12` · `lg 16` · `xl 24` · `full 999`. Cartes de session : `xl`. Artwork du player : `28`.
- Espacements : `4 / 8 / 16 / 20 / 24 / 32`.
- Cartes verre : fond `rgba(13,11,28,0.92)` (sombre) / `#FFFDF8` (clair), bordure 1 px `divider`, rayon 24, + filet d'accent de 2,5 px en haut sur les cartes mises en avant (`DecoLines.stripe`).
- Ombres : reprendre les 4 niveaux `sm/md/lg/xl` de `Shadows` (élévations 1→8).
- **Atmosphère (remplace les « aurora gradients » de Zen) :** `LinearGradient` `#03040D → #120D23` + orbites SVG `rgba(234,212,180,0.24)`, poussière d'étoiles `rgba(234,212,180,0.7)`, voile `rgba(25,35,68,0.42)`, halo or à 16 % d'opacité. Deux variantes : `immersive` (welcome, player, respiration) et `subtle` (onglets, listes).

### 5.5 Mapping Uniwind (CSS-first)

Aucun `tailwind.config.js`, aucun `babel.config.js` : tout vit dans `global.css`.
L'invariant (fontes, tailles, rayons) va dans `@theme`, les couleurs sont déclarées par
thème dans `@layer theme` avec `@variant` :

```css
@import 'tailwindcss';
@import 'uniwind';

@theme {
  --font-display: 'Fraunces_600SemiBold';
  --text-h1: 28px;
  --text-h1--line-height: 34px;
  --radius-xl: 24px;
  --spacing-gutter: 20px;
  /* couleurs déclarées ici pour générer les utilitaires */
}

@layer theme {
  :root {
    @variant light { --color-ink: #fbfaf7; --color-ivory: #2a2838; /* … */ }
    @variant dark  { --color-ink: #03040d; --color-ivory: #fff9ef; /* … */ }
  }
}
```

Une couleur `--color-ivory-muted` produit `text-ivory-muted`, `bg-ivory-muted`, etc.
Le `ThemeProvider` passe la préférence à `Uniwind.setTheme('light' | 'dark' | 'system')`
et lit le thème **résolu** via `useUniwind()`. La persistance reste en AsyncStorage.

**Règle d'écriture des composants.** Une variante typographique ne porte jamais de
couleur : le composant `Text` sépare `variant` (fonte + taille) de `tone` (couleur). Deux
classes `text-*` concurrentes sont une source de régressions de contraste silencieuses —
c'est ce qui a motivé le choix d'Uniwind (cf. [ADR-001](adr-001-nativewind-vs-uniwind.md)).

### 5.6 Signature sensible

Ce qui distingue Meditation de l'app journal n'est pas une texture, c'est **le temps**.
Le verre existe déjà chez Noctalia journal ; en faire la signature ici donnerait un
re-skin. Trois éléments, dans cet ordre d'importance :

**1. Le souffle.** Une unique `SharedValue` Reanimated dans `BreathProvider`, oscillant
0 → 1 → 0 en 11 s (5,5 s inspiration / 5,5 s expiration, easing sinus) : la cohérence
cardiaque, exactement ce que les exercices enseignent. Toutes les surfaces qui respirent
la lisent, donc **halo, filets dorés et anneau du lecteur sont en phase** — l'interface
inspire et expire comme un seul corps. Coût : une animation pour toute l'app, sur le
thread UI, quel que soit le nombre de consommateurs.

| Surface | Amplitude |
|---|---|
| Halo du fond | opacité 0,84 → 1,00 |
| Filet champagne des cartes mises en avant | opacité 0,77 → 0,95 |
| Anneau du bouton lecture | échelle 1,00 → 1,02 |

Les plages doivent **plafonner à 1,00** : au-delà, l'opacité est écrêtée et la surface
passe une partie du cycle collée au maximum au lieu de respirer.

`prefers-reduced-motion` fige `progress` à 0,5 : chaque surface se pose sur sa valeur
moyenne, une app immobile paraît alors voulue et non inachevée.

**2. Le silence progressif** — la signature d'interaction. Pendant une séance, les
commandes s'effacent après 4 s sans geste ; un toucher les rappelle. `ProgressiveSilence`
enveloppe le chrome, jamais le contenu : masqué, il quitte l'arbre d'accessibilité et
cesse de recevoir les touchers, pour que le geste qui le rappelle ne le déclenche pas.

**3. Le grain.** Un bruit tuilé de 96 px à 3,5 % la nuit, 2,2 % le jour, par-dessus le
fond et les surfaces vitrées. C'est ce qui sépare le verre dépoli d'un matériau système
du clair de lune à travers la brume, et cela convient à une palette champagne sur encre,
qui est une palette de papier et d'argentique. Un bitmap répété : ni flou, ni shader.

**Le verre est une texture d'appui, pas la signature.** Une surface `GlassCard` par écran
au maximum, jamais dans une liste qui défile (`BlurView` coûte cher sur Android, et tout
frost aplatit la hiérarchie qu'il devrait créer). Partout ailleurs : `Card`.

**Aucune transition qui glisse.** Fondus uniquement, 640 ms, easing sinus.

---

## 6. Modèles de données

```ts
// Extraits simplifiés : lib/types.ts, content/breathing.ts,
// context/SettingsContext.tsx et lib/streak.ts
export type SessionCategorySlug =
  | 'sleep' | 'stress' | 'focus' | 'anxiety' | 'gratitude' | 'dream-prep';

export type MeditationSession = {
  id: string;
  categorySlug: SessionCategorySlug;
  durationSec: number;
  benefitCount: 3;            // clés session.<id>.benefit.<index>
  isPremium: boolean;         // métadonnée conservée, aucun verrou de séance en v1
  accent: readonly [string, string];
};

export type BreathingPatternId = 'calm' | 'box' | 'four-seven-eight' | 'coherent';
export type BreathingPattern = {
  id: BreathingPatternId;
  phases: { type: 'inhale' | 'hold' | 'exhale' | 'rest'; seconds: number }[];
  defaultDurationMin: 1 | 3 | 5 | 10;
  accent: readonly [string, string];
};

// état utilisateur (local)
export type LocalProfile = {
  displayName: string; avatarUri: string | null;
};
export type PracticeEntry = { dateISO: string; sessionId?: string; patternId?: BreathingPatternId; seconds: number };
export type Streak = { current: number; longest: number; practisedToday: boolean };
export type Progress = Record<string /* sessionId */, { positionSec: number; completedCount: number; lastPlayedISO: string }>;
```

Clés AsyncStorage (préfixe `@noctalia-med/`) : `profile`, `onboarding`, `favorites`, `progress`, `practice-log`, `streak`, `theme`, `language`, `world`, `purchased-worlds`, `reminders`, `player-prefs`. Titres et descriptions des séances : clés `session.<id>.*` ; aucun fichier audio propre à une séance dans le catalogue.

---

## 7. Contenu v1

- **6 catégories** : Sommeil, Stress, Concentration, Anxiété, Gratitude, Préparation au rêve (la dernière est le pont éditorial avec Noctalia).
- **24 sessions gratuites** (4 par catégorie), durées 5 / 10 / 15 / 20 min. Les métadonnées `isPremium` du catalogue ne restreignent pas l’accès actuel : aucune séance, aucun rythme ni minuteur payant.
- **6 personnalités sonores**, une par univers, composées localement à partir de pluie, océan, bruit brun et d'un signal de premier souffle. Aucune parole en v1.
- **4 patterns de respiration** :
  | Pattern | Cycle |
  |---|---|
  | Apaisant (`calm`) | 4 s inspire · 6 s expire |
  | Carré (`box`) | 4 · 4 · 4 · 4 |
  | 4-7-8 | 4 inspire · 7 rétention · 8 expire |
  | Cohérence cardiaque (`coherent`) | 5,5 s · 5,5 s |
- **3 ambiances** en boucle : pluie, océan, bruit brun (réutilisables depuis `assets/audio/sleep/` de Noctalia).

Le catalogue est **statique et typé** (`content/sessions.ts`) en v1 — comme Zen, l'app n'a pas de backend de contenu.

---

## 8. Architecture audio & distribution des pistes

### 8.1 Lecture

- `services/audioService.ts` encapsule `expo-audio` ; interface unique consommée par `PlayerProvider`.
- Un lecteur de parcours calé sur la durée de séance + une texture secondaire optionnelle selon l'univers.
- Mode audio : `playsInSilentMode: true`, `shouldPlayInBackground: true`, `interruptionMode: 'doNotMix'`.
- iOS : `UIBackgroundModes: ["audio"]`. Android : service de premier plan + notification média.
- Reprise : la position native est synchronisée et persistée dans `progress`, notamment à la pause, au saut et au passage en arrière-plan (`PlayerContext`).
- Mini-player : composant persistant rendu dans `(drawer)/(tabs)/_layout.tsx`, masqué sur `/player/[id]`.
- **Mode mock applicatif** (`EXPO_PUBLIC_MOCK_MODE=true`) : les achats et données sont simulés, mais les sons locaux restent réels pour les revues produit. `EXPO_PUBLIC_MOCK_AUDIO=true` est le seul opt-in qui simule la progression sans fichier audio.

### 8.2 Budget audio local

Inventaire des fichiers de `apps/meditation/assets/audio/` (octets, hors compression store) :

| Poste | Volume |
|---|---|
| `ambience/rain.m4a`, `ocean.m4a`, `brown-noise.m4a` — 3 × 5 min | 1 569 673 + 1 581 095 + 1 580 572 |
| `ui/first-breath.m4a` — signal bref | 91 514 |
| **Total audio v1 embarqué : 4 fichiers** | **4 822 854 octets (≈ 4,82 Mo)** |

Les boucles sont embarquées : l'expérience reste instantanée et hors ligne, sans dépendre d'un catalogue de paroles distant.

### 8.3 Distribution retenue

- **Tout l'audio v1 est gratuit et embarqué** : trois boucles de cinq minutes et un signal bref. Le parcours reste instantané et hors ligne.
- Le lecteur répète la boucle native autant de fois que nécessaire tout en exposant la durée réelle de la séance (5, 10, 15 ou 20 min) à la progression et à l'accessibilité.
- Les six univers se différencient par la matière, la superposition, le niveau et un léger changement de vitesse ; aucun fichier parlé, bucket distant ou cache média n'est requis.
- **Objectif de taille** : téléchargement store ≤ 60 Mo iOS et ≤ 50 Mo Android.

---

## 9. Moteur de respiration

`hooks/useBreathEngine.ts` : machine à états dérivée de `BreathingPattern.phases`, pilotée par `withTiming` sur une `SharedValue` (`scale` 0,55 → 1,0), boucle jusqu'à expiration du timer global.
- Rendu de l'anneau en `react-native-svg` + `useAnimatedProps` (pas de re-render JS par frame).
- Haptique : signatures de phase via `lib/breathGuidance.ts`, désactivables par l’utilisateur. Réduire les animations fige l’anneau mais conserve le guidage vibratoire.
- `prefers-reduced-motion` : remplacer l'anneau animé par une jauge linéaire + compte à rebours.
- Une session de respiration terminée alimente le journal de pratique et la série, comme une session guidée.

---

## 10. Comptes : aucun en v1

**La v1.0 n'a ni compte, ni serveur applicatif.** Zen n'en a pas non plus, et rien dans le périmètre n'en réclame : le catalogue est embarqué, la lecture est locale, les favoris / la progression / les séries / les préférences vivent en AsyncStorage, et RevenueCat gère seul les droits d'accès et la restauration d'achat via le compte App Store ou Play.

Conséquences directes, toutes favorables :

- Étiquette de confidentialité store **« aucune donnée collectée »**, pas de politique de conservation à tenir, surface RGPD nulle.
- Aucun coût d'infrastructure, aucune astreinte, aucune migration de schéma.
- Aucun écran de connexion bloquant à l'entrée : l'utilisateur médite au premier lancement.

### 10.1 Les écrans d'auth restent construits, mais éteints

Les écrans 6 et 7 sont développés (parité avec Zen, et bascule future en une variable), mais pilotés par `EXPO_PUBLIC_ACCOUNTS_ENABLED`, à `false` dans les builds store v1.0 :

- `/welcome` mène directement à l'onboarding ; `/(auth)/*` est injoignable.
- `/settings/account` gère le profil **local** : prénom, avatar, objectifs, remise à zéro des données.

> **Règle de review :** ne jamais publier un bouton de connexion non fonctionnel (rejet App Store 2.1). Le drapeau est la garantie : soit l'auth marche, soit elle n'est pas affichée.

### 10.2 Le jour où l'on activera les comptes

Trois besoins — et **seulement** ces trois — justifieront de rouvrir le sujet : synchronisation multi-appareils, compte unique partagé avec l'app Noctalia, abonnement acheté sur iOS et utilisé sur Android. Décision à prendre sur les chiffres de rétention post-lancement, pas maintenant.

Le jour venu, la marche est courte : Supabase est déjà en place pour Noctalia, `authService` est déjà l'unique point d'entrée dans le code, et l'état local est déjà sérialisable tel quel. Contraintes qui s'appliqueront alors : Sign in with Apple obligatoire dès qu'un autre provider social est proposé (App Store 4.8), et suppression de compte en self-service (App Store 5.1.1(v)).

---

## 11. Accès commercial actuel

- **Seul modèle commercial retenu : l’achat unique d’univers.** Aucune séance, aucun rythme, aucun minuteur ni fichier audio n’est payant.
- **État livré : les ventes d’univers sont désactivées**, via `WORLD_SALES_ENABLED = false` dans `constants/worldSales.ts`. `constants/worlds.ts` expose les six univers en accès `free` ; `WorldPurchaseContext` n’initialise pas le SDK magasin au démarrage. Ne pas présenter trois univers comme déjà en vente.
- Le flux conservé prévoit trois produits non récurrents (`constants/worldProducts.ts`) : **Marée profonde** (`tide`, `noctalia.meditation.world.tide`), **Sanctuaire lunaire** (`sanctuary`, `noctalia.meditation.world.sanctuary`) et **Temple des nuages** (`cloud`, `noctalia.meditation.world.cloud`). Constellation, Aube intérieure et Forêt intérieure restent gratuits si les ventes sont activées.
- `services/worldPurchaseServiceReal.ts` demande les produits RevenueCat `NON_SUBSCRIPTION` et leur prix localisé ; `/world/[id]` appelle `purchaseWorld`, puis poursuit dans l’univers débloqué. Les droits proviennent de `allPurchasedProductIdentifiers`, pas d’un abonnement.
- « Restaurer » appelle `restoreWorlds` → `restorePurchases` et recalcule les univers possédés ; une restauration vide ou en erreur affiche un message sans inventer de droit. Le bouton commercial n’est affiché que pour un univers d’accès `purchase`. Achat, déblocage et restauration réels restent à qualifier sur chaque store.
- Offres et droits se chargent séparément : une offre indisponible n’efface pas un droit connu ; un droit inconnu n’est pas un refus. Le démarrage général n’attend pas le catalogue commercial. Les tests simulent aussi l’activation des ventes.
- Le code d’abonnement est historique et désactivé : `EXPO_PUBLIC_SUBSCRIPTIONS_ENABLED=false` par défaut (`lib/env.ts`). `SubscriptionContext` accorde gratuitement les anciennes capacités « Plus », sans initialiser l’abonnement ; `/paywall` redirige vers l’accueil. Il n’y a ni offre Noctalia Plus, ni formule mensuelle/annuelle, ni paywall de séance, rythme ou minuteur dans le périmètre actuel.
- Les modes de test n’attestent ni achat réel ni disponibilité en magasin.

---

## 12. Internationalisation

6 langues, identiques à Noctalia : **en, fr, es, de, it, pt**.
- `lib/i18n/{en,fr,es,de,it,pt}.ts`, clés plates (`player.controls.play`), hook `useTranslation()`.
- Langue détectée via `expo-localization`, surchargeable dans `/settings/language`, persistée.
- Le contenu du catalogue référence des **clés**, jamais du texte en dur — y compris les titres et bénéfices des sessions.
- L’audio est non verbal et commun aux six langues ; l’interface et les textes du catalogue sont localisés.

---

## 13. Accessibilité

- Contraste AA sur tous les textes : d'où la règle `accent` ≠ texte (§5.2).
- Cibles tactiles ≥ 44×44 pt, `accessibilityRole`/`accessibilityLabel` sur tous les contrôles du player et des cartes.
- Support de la mise à l'échelle des polices jusqu'à 200 % (aucune hauteur fixe sur les conteneurs de texte).
- `AccessibilityInfo.isReduceMotionEnabled()` respecté par l'anneau de respiration, l'artwork animé et les fonds vidéo.
- Fonds vidéo : toujours muets, désactivables dans les réglages, jamais porteurs d'information.
- VoiceOver/TalkBack annonce les changements de phase de respiration (`accessibilityLiveRegion`).

---

## 14. Performance

- Recherche et favoris utilisent actuellement `ScrollView` ; le catalogue reste local et limité à 24 séances.
- `expo-image` avec `cachePolicy="memory-disk"` et `placeholder` blurhash.
- Aucune animation pilotée par le thread JS : Reanimated worklets uniquement.
- Fonds vidéo : ≤ 6 Mo, 1080×1920, H.264, 8–12 s en boucle, chargés en différé et suspendus quand l'écran perd le focus.
- Budget : démarrage à froid < 2 s sur un appareil Android milieu de gamme ; passage à la lecture < 400 ms.

---

## 15. Tests & qualité

| Niveau | Outil | Périmètre minimal |
|---|---|---|
| Unitaire | Jest + jest-expo + `@testing-library/react-native` | `useBreathEngine` (durées de phases), `useStreak` (bascule de jour, fuseau, rupture), sélection de la session du jour, accès gratuit et droits d’univers, formatage des durées |
| Composant | RNTL | lecture et reprise (`PlayerContext.test.tsx`), cartes de pratique, écrans d’univers, états vides et erreurs de persistance |
| E2E | TesterArmy (`tools/e2e/tests/meditation*.e2e.ts`) | natif : onboarding/onglets, favoris ajoutés et retirés après redémarrage, respiration démarrage/pause/reprise/sortie, langue persistée, lecture embarquée, saut de 15 s/reprise, arrière-plan, fin et historique/série uniques, effacement local. Web : navigation compacte avec mouvement réduit, parcours éditorial/historique/réglages, favoris persistés, étape suivante, reprise et fin sans doublon. Personas web/natif : recherche/enregistrement et exercice de respiration. Aucun achat ou restauration store réel couvert |
| Statique | `tsc --noEmit` (TS 6, strict), ESLint (config Expo) | zéro erreur, zéro warning sur `scripts` |

Guides : https://docs.expo.dev/guides/using-e2e/ et [tools/e2e/README.md](../tools/e2e/README.md). Pins du manifeste et du lockfile : `e2e` 0.25.0 (stable), `@e2e-dev/web` 0.17.0, `@e2e-dev/mobile` 0.12.9 ; ne pas confondre avec les nightlies 0.25.1. Depuis `apps/meditation` : `npm run test:testerarmy` (web), `npm run test:testerarmy:mobile -- android|ios` (Release installé, cible dédiée identifiée via `E2E_DEVICE`, reçu `E2E_RELEASE_RECEIPT=<build>/release.json`). Depuis `tools/e2e`, rédaction : `E2E_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 npx e2e run --watch`. La présence des parcours ne prouve pas leur exécution sur appareil.

`testID` ajoutés uniquement là où l'automatisation en a besoin, centralisés dans `lib/testIDs.ts` (convention Noctalia).

---

## 16. Assets à produire

| Asset | Quantité | Spécification |
|---|---|---|
| Boucles d'ambiance | 3 | `.m4a` ~40 kbps, 5 min, boucle sans couture (réutilisables depuis `assets/audio/sleep/` de Noctalia) |
| Signal de premier souffle | 1 | `.m4a` bref, doux, jamais bouclé |
| Artworks de sessions | ✅ 60 | `assets/session-artwork/` : 24 séances + 6 catégories, chacune en variantes sombre et claire (`light/`). |
| Fonds vidéo | ✅ 4 | Générés puis réencodés en 720×1278, muets, **586 590 octets au total** — des dégradés flous se compressent énormément et le 1080p ne portait aucune information de plus. Placés par `Screen`, sous l'atmosphère. |
| Icône d'app + splash | ✅ | Croissant champagne dans un anneau fin, généré par `scripts/generate-brand-assets.py` — rendu analytique, aucune dépendance graphique. Sept fichiers, 117 515 octets (hors grain). Splash décliné : ambre profond sur papier (4,1:1), champagne sur encre (9,2:1). |
| Illustrations d'états vides | ✅ 4 | Traits champagne dans le langage de l'atmosphère (`EmptyIllustration`) : signet vide, loupe sur ciel vide, pastilles de calendrier creuses, croissant dans une orbite rompue. Chacune montre une absence, jamais un échec. |
| Icônes | ✅ | `IconSymbol` repris de l'app journal : SF Symbols sur iOS, MaterialIcons ailleurs. Aucun jeu maison. |

Les visuels peuvent être générés (pipeline Higgsfield déjà en place côté marque) ; la direction artistique doit rester cohérente avec les artworks de rêves de Noctalia.

---

## 17. Configuration applicative

```jsonc
{
  "name": "Noctalia Meditation",
  "slug": "noctalia-meditation",
  "scheme": "noctaliameditation",
  "ios":     { "bundleIdentifier": "com.noctalia.meditation", "infoPlist": { "UIBackgroundModes": ["audio"] } },
  "android": { "package": "com.noctalia.meditation",
               "permissions": ["FOREGROUND_SERVICE", "FOREGROUND_SERVICE_MEDIA_PLAYBACK", "POST_NOTIFICATIONS", "com.android.vending.BILLING"] },
  "userInterfaceStyle": "automatic"
}
```

Variables `EXPO_PUBLIC_*` : `EXPO_PUBLIC_MOCK_MODE`, `EXPO_PUBLIC_MOCK_AUDIO`, `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`, `EXPO_PUBLIC_ACCOUNTS_ENABLED`, `EXPO_PUBLIC_SUBSCRIPTIONS_ENABLED`. Accès **uniquement** via `lib/env.ts` avec union de clés typée et `switch` statique (règle Noctalia : pas de `process.env[key]` dynamique, jamais de secret dans `EXPO_PUBLIC_*`).

Profils : `.env.mock`, `.env.real`, `.env.teststore` + `scripts/expo-safe-runner.js` repris de Noctalia.

Deep links croisés : `noctalia://recording` depuis `/session-complete` (« Noter mon rêve »), avec repli sur le store si l'app Noctalia n'est pas installée.

---

## 18. Lots de livraison

| Lot | Contenu | Sortie |
|---|---|---|
| **L0 — Fondations** | Expo 58 + Uniwind + Tailwind v4 mappé sur les tokens Noctalia, polices, `ThemeProvider`, `NightBackground`, kit UI (Button, Card, GlassCard, Chip, Sheet) | Écran de démo qui prouve clair/sombre |
| **L1 — Parcours d'entrée** | Welcome, 4 étapes d'onboarding, écrans d'auth derrière `ACCOUNTS_ENABLED`, routeur de démarrage, introduction au souffle, **i18n en 6 langues** | Écrans 1–7 |
| **L2 — Bibliothèque** | Catalogue statique (24 séances, 6 catégories, 6 univers), barre d'onglets, Accueil, Recherche, Catégorie, Détail de séance, Favoris | Écrans 8, 10, 12, 15, 16 |
| **L3 — Lecture** | `audioService` (+ mock audio explicite), `PlayerProvider`, lecteur plein écran, personnalité sonore de l'univers, coupure du son, silence progressif, mini-lecteur, minuteur de fondu, fin de séance | Écrans 13, 23 |
| **L4 — Respiration** | `useBreathEngine` (horloge unique, phases pures), liste des 4 rythmes, exercice animé, repli `prefers-reduced-motion`, journal de pratique | Écrans 9, 14 |
| **L5 — Profil & séries** | Journal de pratique, séries, statistiques, calendrier | Écran 11 |
| **L6 — Réglages** | Réglages, profil local + photo, langue, rappels planifiés (`notificationService` + mock), aide/FAQ, légal | Écrans 18–22, 24 |
| **L7 — Monétisation** | Achats uniques d’univers RevenueCat (+ magasin simulé), déblocage et restauration conservés ; ventes désactivées au lancement (§11) | `/world/[id]` |
| **L8 — Finition** | 6 langues · accessibilité et parcours TesterArmy (couverture et limites §15/§21) · ✅ icône et splash · ✅ icônes et états vides · ✅ fonds vidéo · ⬜ préparation stores | Release candidate |

---

## 19. Hors périmètre v1

- **Comptes utilisateur, backend applicatif et synchronisation multi-appareils** (cf. §10) ; Zen n'en a pas non plus.
- Tout abonnement, propre à Meditation ou partagé entre apps ; achat multiplateforme iOS ↔ Android. Seuls les achats uniques d’univers relèvent du modèle commercial (§11).
- Audio distant, CDN, cache de téléchargement et audio payant : toutes les ambiances et séances utilisent les fichiers locaux embarqués gratuits.
- Programmes/parcours multi-jours, défis, social, partage.
- Apple Watch / widgets / Live Activities.
- Voix humaines ou guidage parlé, quelle que soit la langue. Cette capacité est reportée à une feature dédiée après la v1.
- Version web.

---

## 20. Questions ouvertes (arbitrage nécessaire)

1. **Étape « rappel » dans l’onboarding** : étape dédiée implémentée dans `app/(onboarding)/reminder.tsx`, distincte de l’intention et de l’introduction au souffle ; pas d’arbitrage de parité à rouvrir.
2. **Activation des achats uniques d’univers** : modèle retenu (§11), mais ventes désactivées dans le code livré ; leur activation et qualification store restent à décider. Aucun abonnement à arbitrer pour la v1.
3. ~~**Dépôt**~~ — **tranché le 2026-08-19 : monorepo.** L'app vit dans `apps/meditation/` du dépôt `dreamer` (cf. §3).
4. ~~**Voix**~~ — **tranché pour la v1 : aucune voix humaine ou synthétique.** Une feature future devra faire l'objet d'un choix produit distinct et rester optionnelle.
5. **Distribution audio** : tranchée — fichiers locaux embarqués et gratuits ; aucun hébergement distant ni cache à choisir.
6. ~~**NativeWind v4 ou Uniwind**~~ — **tranché le 2026-08-19 : Uniwind** (cf. [ADR-001](adr-001-nativewind-vs-uniwind.md)). Le §2 est mis à jour en conséquence.

---

## 21. Critères d'acceptation de la v1

Les chemins de tests ci-dessous sont relatifs à `apps/meditation/`, sauf les parcours `tools/e2e/` relatifs à la racine. `[~]` indique une couverture partielle ou une qualification manquante ; aucun résultat appareil/store n’est déduit du code.

- [~] Les routes actives existent et sont atteignables ; aucune route morte. *`app/` inclut aussi `journey`, `history`, `world/[id]` et `(onboarding)/breath-intro` ; `tests/startup/StartupRoute.test.tsx` et `tools/e2e/tests/meditation.web.e2e.ts` couvrent l’entrée et des destinations principales, pas un audit exhaustif des routes et gardes.*
- [~] Chaque écran est correct en clair **et** en sombre, avec l’atmosphère Noctalia. *`tests/worlds/WorldScene.test.tsx`, `tests/worlds/useChromeTheme.test.tsx` et `tests/a11y/EssentialTextReflow.test.tsx` couvrent des contrats ciblés ; inspection visuelle de tous les écrans dans les deux apparences non établie ici.*
- [~] Zéro couleur en dur hors tokens autorisés. *Sources : `global.css`, `constants/theme.ts`, palette racine `constants/noctaliaPalette.ts` ; contrôle disponible : `npm run brand:check`. Audit exhaustif des valeurs hors tokens non exécuté ici.*
- [x] Zéro chaîne d’interface en dur : tout passe par i18n, dans les 6 langues. *Preuve historique L8 : interface et catalogue localisés, allemand vérifié à l’écran. Inventaire actuel : 597 clés par langue (465 d’interface + 132 de contenu), et non 375. `tests/lib/i18n.test.ts` vérifie la parité des clés et des placeholders ; suite ciblée passée. Cette preuve historique ne constitue pas une nouvelle inspection exhaustive des écrans actuels.*
- [~] Lecture audio continue écran verrouillé sur iOS et Android, reprise à la position exacte. *`app.json` et `services/audioServiceReal.ts` configurent l’arrière-plan ; `tests/services/audioServiceReal.test.ts` couvre la position native. `tools/e2e/tests/meditation.mobile.e2e.ts` vérifie arrière-plan et reprise, mais ne verrouille pas l’écran ; qualification réelle sur les deux OS à produire.*
- [x] Les 4 patterns de respiration respectent leurs durées de phase à ±100 ms sur 5 minutes. *Preuve historique L4 : mesuré à l’écran, expiration 7,99 s / inspiration 4,02 s. `tests/lib/breathing.test.ts` vérifie les bornes exactes après cinq minutes pour les quatre rythmes (suite ciblée passée) ; `tests/hooks/useBreathEngine.test.ts` couvre pause/reprise et fin. Les mesures historiques ne constituent pas une nouvelle qualification de rendu sur appareil.*
- [x] La série s’incrémente une fois par jour civil local et se rompt après un jour manqué. *`lib/streak.ts` et `tests/lib/streak.test.ts` couvrent ces cas ; Jest ciblé : 6 suites et 87 tests passés (commande ci-dessous). L’unicité après fin et redémarrages est aussi une assertion des parcours web et mobile, sans résultat natif revendiqué ici.*
- [~] Achat unique d’univers → déblocage → restauration. *`tests/context/WorldPurchaseContext.test.tsx`, `tests/context/WorldPurchaseContextReliability.test.tsx` et `tests/worlds/WorldPurchaseScreen.test.tsx` couvrent magasin simulé, droits/offres, restauration et erreurs avec ventes activées dans les tests. `tests/worlds/WorldFreeLaunch.test.tsx` vérifie les six univers gratuits et l’absence d’initialisation magasin dans la configuration livrée. Achat/restauration réels non qualifiés.*
- [~] Aucun appel réseau au premier lancement : onboarding et première session jouables en mode avion. *Catalogue et audio locaux (`content/sessions.ts`, `content/worldSounds.ts`), SDK commercial non initialisé selon `tests/worlds/WorldFreeLaunch.test.tsx` ; aucune capture réseau ni exécution en mode avion fournie ici.*
- [ ] Téléchargement store ≤ 60 Mo (iOS) / ≤ 50 Mo (Android) ; toutes les séances se lisent hors ligne dès l’installation. *Quatre fichiers audio embarqués, 4 822 854 octets (§8), mais aucun poids de téléchargement store ni parcours hors ligne sur build installé vérifié ici.*
- [~] Aucun compte ni backend applicatif actif dans la v1 livrée (`ACCOUNTS_ENABLED=false` → `/(auth)/*` injoignable). *`lib/env.ts` et `app/(auth)/_layout.tsx` gardent les écrans ; du code d’auth désactivé subsiste, sans preuve de suppression du bundle.*
- [x] `tsc --noEmit` et `eslint` passent sans erreur. *Exécutés séquentiellement depuis `apps/meditation` sur le code du commit `49fa2cb8047e603d194873d4115778a82e659848`, avec uniquement cette spécification modifiée : `~/.local/bin/mise exec -- npm run typecheck`, puis `~/.local/bin/mise exec -- npm run lint` ; deux sorties 0, contrat de tokens : 55 comparaisons validées.*
- [~] Le parcours E2E « onboarding → session → fin » passe sur émulateur Android. *`tools/e2e/tests/meditation.mobile.e2e.ts` contient lecture embarquée, arrière-plan, fin et historique/série sans doublon ; commande depuis `apps/meditation` : `E2E_DEVICE=<émulateur-dédié> E2E_RELEASE_RECEIPT=<build>/release.json npm run test:testerarmy:mobile -- android`. Aucun résultat d’exécution Android établi ici.*

Vérification Jest ciblée depuis `apps/meditation` : `~/.local/bin/mise exec -- npx jest --runInBand tests/lib/breathing.test.ts tests/lib/streak.test.ts tests/lib/i18n.test.ts tests/worlds/WorldFreeLaunch.test.tsx tests/context/WorldPurchaseContext.test.tsx tests/context/WorldPurchaseContextReliability.test.tsx`.
