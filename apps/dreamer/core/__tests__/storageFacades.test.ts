import { describe, expect, it, jest } from '@jest/globals';

// Each owner's storage is a facade that picks its mock in mock mode and its real module
// otherwise. A wrong choice writes a tester's dreams to the device, or shows a user an
// empty in-memory journal: no journey sees which module answered.
const FACADES = [
  ['@/shared/storage/preferences', 'getThemePreference'],
  ['@/apps/dreamer/core/preferences', 'getRitualPreference'],
  ['@/apps/dreamer/features/capture/draftStorage', 'getRecordingDraft'],
  ['@/apps/dreamer/features/journal/storage', 'getSavedDreams'],
] as const;

function loadFacade(facade: string, mockMode: boolean, names: string[]) {
  jest.resetModules();
  const mock: Record<string, jest.Mock> = Object.fromEntries(names.map((name) => [name, jest.fn()]));
  const real: Record<string, jest.Mock> = Object.fromEntries(names.map((name) => [name, jest.fn()]));
  const named = (target: Record<string, jest.Mock>) =>
    new Proxy(target, { get: (object, name: string) => (object[name] ??= jest.fn()) });
  jest.doMock('@/shared/platform/env', () => ({ isMockModeEnabled: () => mockMode }));
  jest.doMock(`${facade}/mock`, () => named(mock));
  jest.doMock(`${facade}/real`, () => named(real));
  return { facade: require(facade) as Record<string, (...args: unknown[]) => unknown>, mock, real };
}

describe('storage facades', () => {
  it.each(FACADES)('%s answers from the real module, and from the mock in mock mode', (path: string, name: string) => {
    const live = loadFacade(path, false, [name]);
    live.facade[name]();
    expect(live.real[name]).toHaveBeenCalledTimes(1);
    expect(live.mock[name]).not.toHaveBeenCalled();

    const mocked = loadFacade(path, true, [name]);
    mocked.facade[name]();
    expect(mocked.mock[name]).toHaveBeenCalledTimes(1);
    expect(mocked.real[name]).not.toHaveBeenCalled();
  });

  it('keeps the server checkpoint on the real journal storage even in mock mode', () => {
    const mocked = loadFacade('@/apps/dreamer/features/journal/storage', true, ['getServerDreamCheckpoint', 'saveServerDreamCheckpoint']);
    mocked.facade.getServerDreamCheckpoint('user:1');
    mocked.facade.saveServerDreamCheckpoint([], 'user:1');
    expect(mocked.real.getServerDreamCheckpoint).toHaveBeenCalledTimes(1);
    expect(mocked.real.saveServerDreamCheckpoint).toHaveBeenCalledTimes(1);
    expect(mocked.mock.getServerDreamCheckpoint).not.toHaveBeenCalled();
    expect(mocked.mock.saveServerDreamCheckpoint).not.toHaveBeenCalled();
  });
});
