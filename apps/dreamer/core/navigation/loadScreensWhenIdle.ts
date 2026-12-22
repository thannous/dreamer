import { scheduleIdleTask } from '@/shared/platform/scheduleIdleTask';

// A native build holds every screen in one bundle, but runs a screen's modules only when its
// route first renders, inside the tap. Requiring them earlier runs them once: nothing mounts,
// and the route then finds them ready.
/* eslint-disable @typescript-eslint/no-require-imports */
const SCREENS: (() => unknown)[] = [
  () => require('@/apps/dreamer/features/trends/TrendsScreen'),
  () => require('@/apps/dreamer/features/chat/DreamChatScreen'),
  () => require('@/apps/dreamer/features/symbols/SymbolDetailScreen'),
];
/* eslint-enable @typescript-eslint/no-require-imports */

const AFTER_STARTUP_MS = 2_000;

/** Waits for the first screen to settle, then takes one screen per idle moment. Returns the cancel. */
export function loadScreensWhenIdle(): () => void {
  let next = 0;
  let task: { cancel: () => void } | undefined;
  const loadNext = () => {
    SCREENS[next]();
    next += 1;
    task = next < SCREENS.length ? scheduleIdleTask(loadNext) : undefined;
  };
  const timer = setTimeout(() => { task = scheduleIdleTask(loadNext); }, AFTER_STARTUP_MS);
  return () => {
    clearTimeout(timer);
    task?.cancel();
  };
}
