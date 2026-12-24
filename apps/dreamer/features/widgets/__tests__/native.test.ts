import { Platform } from 'react-native';

const mockRequireOptionalNativeModule = jest.fn();
jest.mock('expo', () => ({
  requireOptionalNativeModule: (name: string) => mockRequireOptionalNativeModule(name),
}));
let mockLucid = false;
jest.mock('@/shared/platform/appVariant', () => ({
  get isLucidTrainer() { return mockLucid; },
}));
const mockWarn = jest.fn();
jest.mock('@/shared/platform/logger', () => ({ createScopedLogger: () => ({ warn: mockWarn }) }));
const mockCreateURL = jest.fn((path: string, _options?: { queryParams?: Record<string, string> }) => `noctalia://${path}`);
jest.mock('expo-linking', () => ({
  createURL: (path: string, options?: { queryParams?: Record<string, string> }) => mockCreateURL(path, options),
}));

const bridge = {
  directory: 'file:///group/ExpoWidgets/',
  updateTimeline: jest.fn(),
  showSleepTimer: jest.fn().mockResolvedValue(undefined),
  endSleepTimer: jest.fn().mockResolvedValue(undefined),
};
type Service = typeof import('../native');
const load = (): Service => {
  let service: Service | undefined;
  jest.isolateModules(() => {
    service = require('../native');
  });
  return service!;
};
const session = { sound: 'Gentle rain', caption: 'Fades out in', remainingMs: 15 * 60_000, paused: false };
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('noctaliaWidgets', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLucid = false;
    mockRequireOptionalNativeModule.mockReturnValue(bridge);
    jest.replaceProperty(Platform, 'OS', 'ios');
  });
  afterEach(() => jest.restoreAllMocks());

  it('leaves a build without the widgets module alone', async () => {
    mockRequireOptionalNativeModule.mockReturnValue(null);
    const service = load();

    expect(service.getNoctaliaWidgets()).toBeNull();
    service.showSleepTimer(session);
    service.endSleepTimer();
    service.updateCaptureWidget('Tell my dream');
    await flush();

    expect(mockRequireOptionalNativeModule).toHaveBeenCalledTimes(1);
    expect(mockCreateURL).not.toHaveBeenCalled();
    expect(bridge.showSleepTimer).not.toHaveBeenCalled();
    expect(bridge.endSleepTimer).not.toHaveBeenCalled();
  });

  it('skips the bridge for Lucid', () => {
    mockLucid = true;
    expect(load().getNoctaliaWidgets()).toBeNull();
    expect(mockRequireOptionalNativeModule).not.toHaveBeenCalled();
  });

  it('skips the bridge for Android', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    expect(load().getNoctaliaWidgets()).toBeNull();
    expect(mockRequireOptionalNativeModule).not.toHaveBeenCalled();
  });

  it('keeps the existing widget kind, timestamp in milliseconds, label and capture URL', () => {
    const service = load();
    expect(service.getNoctaliaWidgets()?.directory).toBe(bridge.directory);
    expect(mockRequireOptionalNativeModule).toHaveBeenCalledWith('NoctaliaWidgets');
    jest.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    service.updateCaptureWidget('Raconter mon rêve');
    expect(bridge.updateTimeline).toHaveBeenCalledWith('DreamCapture', [{
      timestamp: 1_800_000_000_000, props: { label: 'Raconter mon rêve', url: 'noctalia://recording' },
    }]);
  });

  it('serializes start, pause and end without resetting the interval while an update is pending', async () => {
    const service = load();
    let finish!: () => void;
    bridge.showSleepTimer.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    service.showSleepTimer(session);
    clock.mockReturnValue(1_800_000_010_000);
    service.showSleepTimer({ ...session, caption: 'Paused', remainingMs: 60_000, paused: true });
    service.endSleepTimer();
    await flush();

    expect(bridge.showSleepTimer).toHaveBeenCalledTimes(1);
    const [json, url] = bridge.showSleepTimer.mock.calls[0];
    expect(url).toBe('noctalia://sleep-sounds');
    expect(JSON.parse(json)).toEqual({
      sound: session.sound, caption: session.caption, paused: false, from: 1_800_000_000_000, to: 1_800_000_900_000,
    });
    expect(bridge.endSleepTimer).not.toHaveBeenCalled();

    clock.mockReturnValue(1_800_000_020_000);
    finish();
    await flush();
    const [pausedJson, , staleDate] = bridge.showSleepTimer.mock.calls[1];
    const paused = JSON.parse(pausedJson);
    expect(paused).toEqual({
      sound: session.sound, caption: 'Paused', paused: true, from: 1_800_000_010_000, to: 1_800_000_070_000,
    });
    expect(staleDate).toBe(paused.to + 60_000);
    expect(bridge.endSleepTimer).toHaveBeenCalledTimes(1);
  });

  it('ends a previous launch’s timer and keeps processing after an ActivityKit error', async () => {
    const service = load();
    bridge.showSleepTimer.mockRejectedValueOnce(new Error('Live Activities unavailable'));
    service.endSleepTimer();
    service.showSleepTimer(session);
    service.showSleepTimer({ ...session, remainingMs: -1 });
    await flush();

    expect(bridge.endSleepTimer).toHaveBeenCalledTimes(1);
    expect(mockWarn).toHaveBeenCalledTimes(1);
    const { from, to } = JSON.parse(bridge.showSleepTimer.mock.calls[1][0]);
    expect(to).toBe(from);
  });

  it('passes the dream identity to expo-linking as query parameters', () => {
    load().appLink('journal/10', { remoteId: '42' });
    expect(mockCreateURL).toHaveBeenCalledWith('journal/10', { queryParams: { remoteId: '42' } });
  });
});
