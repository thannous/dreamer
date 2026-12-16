import { Platform } from 'react-native';
import { getAppVersion } from '@/shared/platform/appVersion';
import type { IconSymbol } from '@/shared/ui/icon-symbol';

type Feature = {
  key: string;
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
      { key: 'first_star', icon: 'star.fill' },
      { key: 'links', icon: 'sparkles' },
      { key: 'prints', icon: 'paintbrush.pointed.fill' },
      { key: 'nights', icon: 'moon.stars.fill' },
      { key: 'letter', icon: 'envelope' },
      { key: 'question', icon: 'lightbulb.fill' },
      { key: 'writing', icon: 'pencil' },
      { key: 'conversation', icon: 'bubble.left.and.bubble.right' },
      { key: 'access', icon: 'person.fill' },
      { key: 'reading', icon: 'book.fill' },
    ],
  },
  {
    version: '4.1.0',
    features: [
      { key: 'atlas', icon: 'sparkles' },
      { key: 'editing', icon: 'pencil' },
      { key: 'seals', icon: 'paintbrush.pointed.fill' },
      { key: 'replay', icon: 'play.fill' },
      { key: 'personal', icon: 'star.fill' },
      { key: 'illustration', icon: 'photo.on.rectangle' },
      { key: 'discussion', icon: 'bubble.left.and.bubble.right' },
      { key: 'welcome', icon: 'book.fill' },
      { key: 'guest', icon: 'calendar', platforms: ['ios', 'android'] },
      { key: 'plus', icon: 'person.fill', platforms: ['ios', 'android'] },
      { key: 'tablet', icon: 'doc.on.doc', platforms: ['ios', 'android'] },
      { key: 'widget_colors', icon: 'iphone', platforms: ['ios'] },
    ],
  },
  {
    version: '4.0.0',
    features: [
      { key: 'journal', icon: 'photo.on.rectangle' },
      { key: 'widgets', icon: 'iphone', platforms: ['ios'] },
      { key: 'today', icon: 'sun.max.fill' },
      { key: 'full_moon', icon: 'moon.stars.fill' },
      { key: 'sky', icon: 'sparkles' },
      { key: 'symbols', icon: 'book.fill' },
      { key: 'collection', icon: 'star.fill' },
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
  return releaseNotesFor(getAppVersion(), Platform.OS);
}
