import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import React, { useMemo, type ComponentProps } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActiveTabPill } from '@/components/navigation/TabBarGlass';
import { HapticTab } from '@/components/haptic-tab';
import { LucidGlass } from '@/apps/lucid/core/ui/LucidGlass';
import { getLucidPalette, LucidIcon, LucidSpace, LucidType } from '@/apps/lucid/core/theme';
import { useLucidTrainer } from '@/apps/lucid/core/context/LucidTrainerContext';
import { useTheme } from '@/shared/design/ThemeContext';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Le libellé d'onglet suit l'agrandissement système, mais pas au-delà de 1,2 :
// la barre est le seul élément permanent de l'interface, elle ne peut pas doubler
// de hauteur parce qu'un réglage le demande. Le même plafond borne le texte et
// la barre qui le porte, sinon l'un des deux déborde de l'autre.
const TAB_LABEL_MAX_FONT_SCALE = 1.2;
// Plafond de hauteur. Les écrans réservent `Math.max(insets.bottom, 20) + 92`
// sous leur contenu, la barre occupe `Math.max(insets.bottom, 10) + hauteur` :
// la collision se produirait à 92, on s'arrête à 84 pour garder une marge.
const TAB_BAR_MAX_HEIGHT = 84;

export default function LucidTabsLayout() {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const { content } = useLucidTrainer();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const labels = content.chrome.tabs;
  // Keep room for the 28px icon slot, the full label line and vertical padding.
  // Font scaling can grow the bar up to the space already reserved by screens.
  const tabBarHeight = Math.min(
    Math.round((Platform.OS === 'ios' ? 76 : 72) * Math.min(fontScale, TAB_LABEL_MAX_FONT_SCALE)),
    TAB_BAR_MAX_HEIGHT
  );

  // Expo Router applies each Screen's options in an effect. Keep the option
  // objects stable so applying them cannot trigger a setOptions/render loop.
  const tabOptions = useMemo(() => {
    const screen = (title: string, icon: IconName, testID: string) => ({
      title,
      tabBarButton: (props: ComponentProps<typeof HapticTab>) => (
        <HapticTab {...props} testID={testID} accessibilityLabel={title}>
          {(props.accessibilityState?.selected || props['aria-selected']) ? (
            <ActiveTabPill style={{ position: 'absolute', top: 0, bottom: 0, left: 2, right: 2, borderRadius: 28 }} />
          ) : null}
          {props.children}
        </HapticTab>
      ),
      // L'icône reste seule dans son emplacement : c'est le navigateur qui empile
      // le libellé dessous, lui seul connaît la hauteur disponible.
      tabBarIcon: ({ color, focused }: { color: ColorValue; focused: boolean }) => (
        <Ionicons name={focused ? icon : (`${icon}-outline` as IconName)} size={LucidIcon.lg} color={color} />
      ),
      // Le libellé est repris au navigateur pour une raison : il le rend sans
      // plafond d'agrandissement. À 360 dp un onglet mesure 65px, où « Einstellungen »
      // tient déjà au pixel près ; à 200 % de taille système il pousserait la barre
      // hors de l'écran. `maxFontSizeMultiplier` borne le texte, `flexShrink` le
      // laisse céder dans son emplacement au lieu d'élargir la barre.
      // `adjustsFontSizeToFit` est la pièce qui manquait : à 11px, « Programmes »
      // demande 66px pour 59 disponibles et se faisait tronquer. Un libellé trop
      // long rétrécit jusqu'à 85 % au lieu de perdre ses lettres — un problème de
      // largeur se règle dans la largeur, jamais en raccourcissant la traduction.
      tabBarLabel: ({ color }: { color: ColorValue }) => (
        <Text
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          numberOfLines={1}
          maxFontSizeMultiplier={TAB_LABEL_MAX_FONT_SCALE}
          style={[styles.tabLabel, { color }]}
        >
          {title}
        </Text>
      ),
    });

    // Night and Settings remain routable peers in this navigator, but they are
    // contextual destinations rather than permanent navigation choices: they get
    // no button, so they stay out of the tab bar and its accessibility order,
    // and no slot, since the bar still renders a flex item for every route.
    // Not `href: null`: since Expo Router 58 that marks the tab hidden, and a
    // focused hidden tab is redirected to Today, so the Night card, the profile
    // button and the Night deep link all landed back on Today.
    const hiddenScreen = (title: string) => ({
      title,
      tabBarButton: () => null,
      tabBarItemStyle: styles.hiddenTabBarItem,
    });

    return {
      today: screen(labels.today, 'sparkles', 'lucid-tab-today'),
      journal: screen(labels.journal, 'book', 'lucid-tab-journal'),
      programs: screen(labels.programs, 'map', 'lucid-tab-programs'),
      night: hiddenScreen(labels.night),
      progress: screen(labels.progress, 'stats-chart', 'lucid-tab-progress'),
      settings: hiddenScreen(labels.settings),
    };
  }, [labels.journal, labels.night, labels.programs, labels.progress, labels.settings, labels.today]);

  const navigatorOptions = useMemo(
    () => ({
      headerShown: false,
      sceneStyle: { backgroundColor: palette.background },
      tabBarShowLabel: true,
      tabBarLabelPosition: 'below-icon' as const,
      animation: 'none' as const,
      tabBarActiveTintColor: palette.text,
      tabBarInactiveTintColor: palette.textMuted,
      tabBarHideOnKeyboard: true,
      tabBarButton: HapticTab,
      // The same frosted material and active lens as Dreamer's floating navigation.
      tabBarBackground: () => <LucidGlass pointerEvents="none" radius={36} style={StyleSheet.absoluteFill as never} />,
      tabBarItemStyle: styles.tabBarItem,
      tabBarStyle: {
        position: 'absolute' as const,
        left: width > 760 ? (width - 720) / 2 : 12,
        right: width > 760 ? (width - 720) / 2 : 12,
        bottom: Math.max(insets.bottom, 10),
        height: tabBarHeight,
        paddingTop: LucidSpace.sm,
        paddingBottom: LucidSpace.sm,
        paddingHorizontal: LucidSpace.xs,
        backgroundColor: 'transparent',
        borderTopColor: 'transparent',
        borderColor: 'transparent',
        borderWidth: 0,
        borderRadius: 36,
        elevation: 12,
        shadowColor: '#000',
        shadowOpacity: mode === 'dark' ? 0.38 : 0.12,
        shadowRadius: 20,
        shadowOffset: { width: 0, height: 8 },
        ...(Platform.OS === 'web' ? { maxWidth: 720, alignSelf: 'center' as const } : {}),
      },
    }),
    [
      insets.bottom,
      mode,
      palette.text,
      palette.background,
      palette.textMuted,
      tabBarHeight,
      width,
    ]
  );

  return (
    <Tabs screenOptions={navigatorOptions}>
      <Tabs.Screen name="index" options={tabOptions.today} />
      <Tabs.Screen name="journal" options={tabOptions.journal} />
      <Tabs.Screen name="programs" options={tabOptions.programs} />
      <Tabs.Screen name="night" options={tabOptions.night} />
      <Tabs.Screen name="progress" options={tabOptions.progress} />
      <Tabs.Screen name="settings" options={tabOptions.settings} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // Un onglet cède de la largeur à ses voisins au lieu d'élargir la barre : aucune
  // largeur figée ici, les quatre destinations visibles se partagent la place disponible.
  tabBarItem: { flex: 1, minHeight: 48 },
  hiddenTabBarItem: { display: 'none' },
  // Palier « overline » : 11/14. En dessous (10pt) le libellé passait sous les 11pt
  // des HIG et les 12sp de Material, sur l'élément le plus permanent de l'app.
  tabLabel: { fontFamily: 'Outfit_500Medium', fontSize: LucidType.overline[0], lineHeight: LucidType.overline[1], textAlign: 'center', flexShrink: 0, minHeight: LucidType.overline[1] },
});
