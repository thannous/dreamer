import { Platform } from 'react-native';
import { getAppVersion } from '@/shared/platform/appVersion';
import type { IconSymbol } from '@/shared/ui/icon-symbol';

type Feature = {
  key: `release_notes.${string}`;
  icon: Parameters<typeof IconSymbol>[0]['name'];
  platforms?: readonly ('ios' | 'android' | 'web')[];
};

export type ReleaseNotes = {
  version: string;
  features: readonly Feature[];
};

// Newest first. Add a row and six localized title/body pairs per feature.
// The first three applicable features make up the one-time introduction.
export const RELEASES: readonly ReleaseNotes[] = [
  {
    version: '4.2.0',
    features: [
      { key: 'release_notes.first_star', icon: 'star.fill' },
      { key: 'release_notes.links', icon: 'sparkles' },
      { key: 'release_notes.prints', icon: 'paintbrush.pointed.fill' },
      { key: 'release_notes.nights', icon: 'moon.stars.fill' },
      { key: 'release_notes.dream_pages', icon: 'rectangle.stack.fill' },
      { key: 'release_notes.letter', icon: 'envelope' },
      { key: 'release_notes.question', icon: 'lightbulb.fill' },
      { key: 'release_notes.writing', icon: 'pencil' },
      { key: 'release_notes.conversation', icon: 'bubble.left.and.bubble.right' },
      { key: 'release_notes.access', icon: 'person.fill' },
      { key: 'release_notes.reading', icon: 'book.fill' },
      { key: 'release_notes.memories', icon: 'book.closed.fill' },
      { key: 'release_notes.keyboard', icon: 'keyboard', platforms: ['android'] },
      { key: 'release_notes.feedback', icon: 'star.fill', platforms: ['android'] },
    ],
  },
  {
    version: '4.1.0',
    features: [
      { key: 'release_notes.atlas', icon: 'sparkles' },
      { key: 'release_notes.editing', icon: 'pencil' },
      { key: 'release_notes.seals', icon: 'paintbrush.pointed.fill' },
      { key: 'release_notes.replay', icon: 'play.fill' },
      { key: 'release_notes.personal', icon: 'star.fill' },
      { key: 'release_notes.illustration', icon: 'photo.on.rectangle' },
      { key: 'release_notes.discussion', icon: 'bubble.left.and.bubble.right' },
      { key: 'release_notes.welcome', icon: 'book.fill' },
      { key: 'release_notes.guest', icon: 'calendar', platforms: ['ios', 'android'] },
      { key: 'release_notes.plus', icon: 'person.fill', platforms: ['ios', 'android'] },
      { key: 'release_notes.tablet', icon: 'doc.on.doc', platforms: ['ios', 'android'] },
      { key: 'release_notes.widget_colors', icon: 'iphone', platforms: ['ios'] },
    ],
  },
  {
    version: '4.0.0',
    features: [
      { key: 'release_notes.journal', icon: 'photo.on.rectangle' },
      { key: 'release_notes.widgets', icon: 'iphone', platforms: ['ios'] },
      { key: 'release_notes.today', icon: 'sun.max.fill' },
      { key: 'release_notes.full_moon', icon: 'moon.stars.fill' },
      { key: 'release_notes.sky', icon: 'sparkles' },
      { key: 'release_notes.symbols', icon: 'book.fill' },
      { key: 'release_notes.collection', icon: 'star.fill' },
    ],
  },
];

export function compareVersions(left: string, right: string): number {
  const [a, b, c] = left.split('.').map(Number);
  const [x, y, z] = right.split('.').map(Number);
  return a - x || b - y || c - z;
}

export function releaseNotesFor(version: string | null, platform: string): ReleaseNotes[] {
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) return [];
  return RELEASES.flatMap((release) => {
    if (compareVersions(release.version, version) > 0) return [];
    const features = release.features.filter(({ platforms }) =>
      !platforms || platforms.some((target) => target === platform)
    );
    return features.length ? [{ version: release.version, features }] : [];
  });
}

export function installedReleaseNotes() {
  const installed = getAppVersion();
  const releases = releaseNotesFor(installed, Platform.OS);
  const latest = releases[0]?.version;
  // Keep the archive available even if a new series ships without an introduction.
  const series = installed?.slice(0, installed.lastIndexOf('.') + 1);
  return { releases, version: series && latest?.startsWith(series) ? latest : null };
}
