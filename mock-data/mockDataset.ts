/**
 * Dev-only selection of the mock journal dataset (break-ui harness).
 *
 * Kept free of fixtures and assets so Dreamer's mock profile host
 * (`apps/dreamer/core/mockProfileHost.ts`) can read it without pulling the worst-case
 * journal into every bundle. Web keeps the choice in `?data=`, which
 * also shows the toggle (see isMockDataToggleRequested).
 */
export type MockDataset = 'demo' | 'worst' | 'empty' | 'one' | 'huge';
export const MOCK_DATASETS: readonly MockDataset[] = ['demo', 'worst', 'empty', 'one', 'huge'];

let selected: MockDataset | null = null;
const listeners = new Set<() => void>();

function readUrlDataset(): MockDataset | null {
  if (typeof window === 'undefined' || !window.location?.search) return null;
  const value = new URLSearchParams(window.location.search).get('data');
  return MOCK_DATASETS.includes(value as MockDataset) ? (value as MockDataset) : null;
}

export function getMockDataset(): MockDataset {
  if (!__DEV__) return 'demo';
  // Cache the first read: in-app redirects (onboarding, tabs) drop the query string.
  selected ??= readUrlDataset() ?? 'demo';
  return selected;
}

export function setMockDataset(dataset: MockDataset): void {
  selected = dataset;
  if (typeof window !== 'undefined' && window.history?.replaceState && window.location) {
    const url = new URL(window.location.href);
    // Kept for every dataset, Demo included: the parameter is what shows the toggle.
    url.searchParams.set('data', dataset);
    window.history.replaceState(window.history.state, '', url.toString());
  }
  listeners.forEach((listener) => listener());
}

export function subscribeMockDataset(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let toggleRequested: boolean | null = null;

/**
 * The toggle covers part of the screen, so it shows only when asked for: `?data=` in the
 * first web URL, or EXPO_PUBLIC_MOCK_DATA_TOGGLE=true for a native dev build. Mock-mode
 * journeys (TesterArmy, verify:pr) never ask, and never see it.
 */
export function isMockDataToggleRequested(): boolean {
  if (!__DEV__) return false;
  if (toggleRequested === null) {
    // Literal access so Metro inlines it into the bundle.
    const nativeFlag = process.env.EXPO_PUBLIC_MOCK_DATA_TOGGLE === 'true';
    const webFlag = typeof window !== 'undefined' && !!window.location?.search
      && new URLSearchParams(window.location.search).has('data');
    toggleRequested = nativeFlag || webFlag;
  }
  return toggleRequested;
}

/** The worst-case account identity, at the same boundary as the mock profile. */
export const WORST_CASE_IDENTITY = {
  displayName: 'Aleksandra Wiśniewska-Kowalczyk',
  email: 'aleksandra.wisniewska-kowalczyk@northwind-industries-holdings.example.com',
};
