// Opening a journal or an offer must not load optional native update, integrity
// or storage modules when this experiment is off. A missing module disables
// measurement, never the reader's action.
function runtime() {
  if (process.env.EXPO_PUBLIC_FIRST_WEEK_ENABLED !== 'true' || __DEV__) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./firstWeekRuntime') as typeof import('./firstWeekRuntime');
  } catch {
    return null;
  }
}

export function firstWeekAvailable() {
  return runtime()?.firstWeekAvailable() ?? false;
}

export function countFirstWeek(action: Parameters<typeof import('./firstWeekRuntime').countFirstWeek>[0]) {
  return runtime()?.countFirstWeek(action) ?? Promise.resolve();
}

export function pruneFirstWeek() {
  return runtime()?.pruneFirstWeek() ?? Promise.resolve();
}

export function forgetFirstWeek() {
  return runtime()?.forgetFirstWeek() ?? Promise.resolve();
}
