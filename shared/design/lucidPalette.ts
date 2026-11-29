import { createNoctaliaTheme, getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import type { ThemeColors } from '@/shared/design/journalTheme';

// Lucid's palette and radius scale. They sit with the shared design tokens because
// the auth screens Lucid shares with Dreamer read them; Lucid code keeps importing
// them from apps/lucid/core/theme.ts, with the rest of its scales.

/** Rayons. `full` sert les pilules et les pastilles, jamais une carte. */
export const LucidRadius = { sm: 8, md: 12, lg: 16, xl: 24, full: 999 } as const;

/** Lucid uses Noctalia's exact art direction, including Morning/Paper and Afterglow/Night.
 * Keep the product's semantic names so its practice and safety states stay intact.
 * `onAccent` is the ink on a filled action, never the screen's background.
 */
export function getLucidPalette(colors: ThemeColors, mode: 'light' | 'dark') {
  const p = getNoctaliaPalette(mode);
  const reading = createNoctaliaTheme(mode, mode);
  return {
    background: p.background,
    backgroundDeep: p.background,
    surface: p.raised,
    surfaceRaised: p.raised,
    surfaceMuted: reading.backgroundSecondary,
    border: p.line,
    // Interactive outlines remain distinguishable on both the ground and cards.
    borderInteractive: p.muted,
    text: p.title,
    textSecondary: p.muted,
    textMuted: p.muted,
    accent: p.accent,
    accentStrong: p.accent,
    // This role also backs labels directly on paintings; keep the composited
    // opaque equivalent so Paper's bronze ink cannot land on a night image.
    accentSoft: reading.backgroundSecondary,
    accentOn: p.accent,
    onAccent: p.onAccent,
    amber: p.status.warning.text,
    amberSoft: p.status.warning.background,
    success: p.status.success.text,
    successSoft: p.status.success.background,
    danger: p.status.danger.text,
    dangerSoft: p.status.danger.background,
    overlay: p.navGlass.solid,
    // The painting carries the atmosphere; do not recolour it with a jade wash.
    atmosphere: [p.backgroundArtwork.transparent, p.backgroundArtwork.transparent, p.backgroundArtwork.transparent] as const,
    inheritedAccent: colors.accent,
  } as const;
}
