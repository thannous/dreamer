const mockLoaded: string[] = [];
const mockIdle: (() => void)[] = [];

jest.mock('@/shared/platform/scheduleIdleTask', () => ({
  scheduleIdleTask: (callback: () => void) => {
    mockIdle.push(callback);
    return { cancel: () => { mockIdle.splice(mockIdle.indexOf(callback), 1); } };
  },
}));
jest.mock('@/apps/dreamer/features/trends/TrendsScreen', () => { mockLoaded.push('trends'); return {}; });
jest.mock('@/apps/dreamer/features/chat/DreamChatScreen', () => { mockLoaded.push('chat'); return {}; });
jest.mock('@/apps/dreamer/features/symbols/SymbolDetailScreen', () => { mockLoaded.push('symbol'); return {}; });

const runIdle = () => mockIdle.shift()?.();

describe('loadScreensWhenIdle', () => {
  let load: () => () => void;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetModules();
    mockLoaded.length = 0;
    mockIdle.length = 0;
    load = require('../loadScreensWhenIdle').loadScreensWhenIdle;
  });
  afterEach(() => { jest.useRealTimers(); });

  it('waits after startup, then runs the code of one screen per idle moment', () => {
    load();
    expect(mockLoaded).toEqual([]);
    jest.advanceTimersByTime(1_900);
    expect(mockIdle).toHaveLength(0);
    jest.advanceTimersByTime(100);
    expect(mockLoaded).toEqual([]);
    runIdle();
    expect(mockLoaded).toEqual(['trends']);
    runIdle();
    expect(mockLoaded).toEqual(['trends', 'chat']);
    runIdle();
    expect(mockLoaded).toEqual(['trends', 'chat', 'symbol']);
    expect(mockIdle).toHaveLength(0);
  });

  it('stops wherever it is when cancelled', () => {
    load()();
    jest.advanceTimersByTime(5_000);
    expect(mockIdle).toHaveLength(0);

    const cancel = load();
    jest.advanceTimersByTime(2_000);
    runIdle();
    cancel();
    expect(mockIdle).toHaveLength(0);
    expect(mockLoaded).toEqual(['trends']);
  });

  it('loads nothing ahead of time in a browser', () => {
    require('../loadScreensWhenIdle.web').loadScreensWhenIdle();
    jest.advanceTimersByTime(5_000);
    expect(mockIdle).toHaveLength(0);
    expect(mockLoaded).toEqual([]);
  });
});
