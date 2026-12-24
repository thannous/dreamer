import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { SleepTimerPresenter } from '@/shared/sleep-sounds/useSleepSoundPlayer';
import { isLucidTrainer } from '@/shared/platform/appVariant';
import { createScopedLogger } from '@/shared/platform/logger';

const log = createScopedLogger('[NoctaliaWidgets]');

// Optional fields must be omitted. The App Group's UserDefaults cannot store null.
export type LastDreamWidgetProps = {
  image?: string;
  title?: string;
  date?: string;
  shortDate?: string;
  eyebrow?: string;
  url: string;
  empty: string;
};

type Entry<Props> = { timestamp: number; props: Props };

type NoctaliaWidgets = {
  /** The folder the app and its widgets share, as a file:// URL. */
  directory: string | null;
  updateTimeline(kind: 'DreamCapture', entries: Entry<{ label: string; url: string }>[]): void;
  updateTimeline(kind: 'LastDream', entries: Entry<LastDreamWidgetProps>[]): void;
  showSleepTimer(props: string, url: string, staleDate: number): Promise<void>;
  endSleepTimer(): Promise<void>;
};

let widgets: NoctaliaWidgets | null | undefined;

/** SwiftUI renders the widgets independently. Older dev clients and Expo Go have no bridge. */
export function getNoctaliaWidgets(): NoctaliaWidgets | null {
  if (widgets === undefined) {
    widgets = Platform.OS === 'ios' && !isLucidTrainer
      ? requireOptionalNativeModule<NoctaliaWidgets>('NoctaliaWidgets')
      : null;
  }
  return widgets;
}

/** A link into the app, in this build's scheme (noctalia, or noctalia-qa for QA). */
export function appLink(path: string, queryParams?: Record<string, string>): string {
  // Loaded with the widgets only: expo-linking reads the native config on import.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('expo-linking') as typeof import('expo-linking')).createURL(path, { queryParams });
}

/** Names the capture widget in the app's language. */
export function updateCaptureWidget(label: string): void {
  const found = getNoctaliaWidgets();
  if (!found) return;
  try {
    found.updateTimeline('DreamCapture', [{ timestamp: Date.now(), props: { label, url: appLink('recording') } }]);
  } catch (error) {
    log.warn('Capture widget not updated', error);
  }
}

// Let each ActivityKit update finish before the next pause, resume or stop.
// Activity failures should never block playback or subsequent sessions.
let timerQueue = Promise.resolve();
function present(update: (bridge: NoctaliaWidgets) => Promise<void>): void {
  const bridge = getNoctaliaWidgets();
  if (!bridge) return;
  timerQueue = timerQueue.then(() => update(bridge)).catch((error: unknown) => {
    log.warn('Sleep timer unavailable', error);
  });
}

/** iOS counts down by itself. Even paused, an abandoned timer goes stale after the interval plus a minute. */
export function showSleepTimer({ sound, caption, remainingMs, paused }: Parameters<SleepTimerPresenter['show']>[0]): void {
  const from = Date.now();
  const to = from + Math.max(0, remainingMs);
  present((bridge) => bridge.showSleepTimer(
    JSON.stringify({ sound, caption, from, to, paused }),
    appLink('sleep-sounds'),
    to + 60_000,
  ));
}

/** Also clears any leftover activities from a previous launch. */
export function endSleepTimer(): void {
  present((bridge) => bridge.endSleepTimer());
}

export const sleepTimerPresenter: SleepTimerPresenter = { show: showSleepTimer, end: endSleepTimer };
