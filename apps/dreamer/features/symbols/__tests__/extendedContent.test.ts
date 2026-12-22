// The symbol screen has no E2E journey that can cut the network between two
// launches, so this covers the offline cases: a first visit offline, a later
// launch offline after one download, and a damaged copy on disk.
const mockFiles = new Map<string, string>();
const mockFetchJSON = jest.fn();
const mockWrites = jest.fn();

jest.mock('expo-file-system', () => {
  class MockDirectory {
    uri: string;
    constructor(parent: { uri: string } | string, name: string) {
      this.uri = `${typeof parent === 'string' ? parent : parent.uri}/${name}`;
    }
    create() {}
  }
  class MockFile {
    uri: string;
    constructor(parent: { uri: string }, name: string) {
      this.uri = `${parent.uri}/${name}`;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    async text() {
      return mockFiles.get(this.uri) ?? '';
    }
    textSync() {
      return mockFiles.get(this.uri) ?? '';
    }
    async digest() {
      return 'checksum:' + mockFiles.get(this.uri);
    }
    write(value: string) {
      mockWrites(this.uri);
      mockFiles.set(this.uri, value);
    }
  }
  return { Directory: MockDirectory, File: MockFile, Paths: { document: { uri: 'doc' } } };
});

jest.mock('@/shared/network/http', () => ({
  fetchJSON: (...args: unknown[]) => mockFetchJSON(...args),
  HttpError: class extends Error { status = 304; },
}));

const WATER = { water: { fullInterpretation: '<p>Deep water.</p>', variations: [] } };
const CACHE_URI = 'doc/symbol-content/en.json';

function loadFreshModule(): typeof import('@/apps/dreamer/features/symbols/extendedContent') {
  let mod: typeof import('@/apps/dreamer/features/symbols/extendedContent') | undefined;
  jest.isolateModules(() => {
    mod = require('@/apps/dreamer/features/symbols/extendedContent');
  });
  return mod!;
}

function openAtlas() {
  let service!: typeof import('../atlasData');
  jest.isolateModules(() => {
    service = require('../atlasData');
  });
  return service;
}

/** The copy on disk is checked against the site once the symbol page has settled. */
async function settlePage() {
  jest.advanceTimersByTime(3_000);
  jest.runOnlyPendingTimers();
  await new Promise(resolve => setImmediate(resolve));
}

describe('symbolExtendedContent', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    mockFiles.clear();
    mockFetchJSON.mockReset();
    mockWrites.mockClear();
  });
  afterEach(() => { jest.useRealTimers(); });

  it('revalidates an unchanged atlas across launches without rewriting or republishing it', async () => {
    const data = { version: 1, base: '/img/atlas', symbols: {} };
    mockFetchJSON.mockImplementationOnce((_url, options) => {
      options.onETag?.('W/"rev1"');
      return data;
    });
    await expect(openAtlas().loadSymbolAtlas()).resolves.toEqual(data);
    let next!: typeof import('../atlasData');
    jest.isolateModules(() => {
      next = require('../atlasData');
      const { HttpError } = require('@/shared/network/http');
      mockFetchJSON.mockRejectedValueOnce(new HttpError());
    });
    const listener = jest.fn();
    next.subscribeSymbolAtlas(listener);
    const cached = next.peekSymbolAtlas();
    mockWrites.mockClear();
    await expect(next.loadSymbolAtlas()).resolves.toBe(cached);
    expect(mockFetchJSON.mock.calls[1][1].headers).toEqual({ 'If-None-Match': 'W/"rev1"' });
    expect(listener).not.toHaveBeenCalled();
    expect(mockWrites).not.toHaveBeenCalled();
    await next.loadSymbolAtlas();
    expect(mockFetchJSON).toHaveBeenCalledTimes(2);
  });

  it('accepts a changed atlas and ignores a malformed validator on the next launch', async () => {
    const data = { version: 1, base: '/img/atlas', symbols: {} };
    const changed = { ...data, base: '/img/edited' };
    mockFetchJSON.mockImplementationOnce((_url, options) => {
      options.onETag?.('"original"');
      return data;
    }).mockImplementationOnce((_url, options) => {
      options.onETag?.('"bad"\r\nX-Test: value');
      return changed;
    }).mockResolvedValueOnce(changed);
    await openAtlas().loadSymbolAtlas();
    const next = openAtlas();
    const listener = jest.fn();
    next.subscribeSymbolAtlas(listener);
    expect(next.peekSymbolAtlas()).toEqual(data);
    await expect(next.loadSymbolAtlas()).resolves.toEqual(changed);
    expect(mockFetchJSON.mock.calls[1][1].headers).toEqual({ 'If-None-Match': '"original"' });
    expect(listener).toHaveBeenCalledTimes(1);
    const later = openAtlas();
    expect(later.peekSymbolAtlas()).toEqual(changed);
    await later.loadSymbolAtlas();
    expect(mockFetchJSON.mock.calls[2][1].headers?.['If-None-Match']).toBeUndefined();
  });

  it('does not send a stale tag for a replaced file, or rewrite equal content without a tag', async () => {
    mockFetchJSON.mockImplementationOnce((_url, options) => {
      options.onETag?.('"original"');
      return WATER;
    });
    await loadFreshModule().loadExtendedSymbolContent('en');
    expect(mockFiles.size).toBe(2);
    const edited = { water: { ...WATER.water, fullInterpretation: 'Another reading' } };
    mockFiles.set(CACHE_URI, JSON.stringify(edited));
    mockWrites.mockClear();
    mockFetchJSON.mockResolvedValueOnce(edited);
    const next = loadFreshModule();
    await expect(next.loadExtendedSymbolContent('en')).resolves.toEqual(edited);
    await settlePage();
    expect(mockFetchJSON).toHaveBeenCalledTimes(2);
    expect(mockFetchJSON.mock.calls[1][1].headers?.['If-None-Match']).toBeUndefined();
    expect(mockWrites).not.toHaveBeenCalled();
  });

  it('rejects on a first visit offline, then downloads once and keeps the copy on disk', async () => {
    const service = loadFreshModule();
    mockFetchJSON.mockRejectedValueOnce(new Error('Network request failed'));
    await expect(service.loadExtendedSymbolContent('en')).rejects.toThrow('Network request failed');

    mockFetchJSON.mockResolvedValueOnce(WATER);
    await expect(service.loadExtendedSymbolContent('en')).resolves.toEqual(WATER);
    expect(mockFetchJSON).toHaveBeenLastCalledWith('https://noctalia.app/content/symbols/en.json', expect.anything());
    expect(JSON.parse(mockFiles.get(CACHE_URI)!)).toEqual(WATER);
  });

  it('serves the copy on disk on a later launch even when the refresh fails', async () => {
    mockFiles.set(CACHE_URI, JSON.stringify(WATER));
    mockFetchJSON.mockRejectedValue(new Error('Network request failed'));

    const service = loadFreshModule();
    await expect(service.loadExtendedSymbolContent('en')).resolves.toEqual(WATER);
    await settlePage();
    expect(mockFetchJSON).toHaveBeenCalledTimes(1);
    expect(service.peekExtendedSymbolContent('en')).toEqual(WATER);
  });

  it('checks the site for edits only once the opened page has settled, one time per launch', async () => {
    mockFiles.set(CACHE_URI, JSON.stringify(WATER));
    const edited = { water: { ...WATER.water, fullInterpretation: 'Edited on the site' } };
    mockFetchJSON.mockResolvedValue(edited);

    const service = loadFreshModule();
    await expect(service.loadExtendedSymbolContent('en')).resolves.toEqual(WATER);
    jest.advanceTimersByTime(2_900);
    await new Promise(resolve => setImmediate(resolve));
    expect(mockFetchJSON).not.toHaveBeenCalled();

    await settlePage();
    expect(service.peekExtendedSymbolContent('en')).toEqual(edited);
    await service.loadExtendedSymbolContent('en');
    await settlePage();
    expect(mockFetchJSON).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mockFiles.get(CACHE_URI)!)).toEqual(edited);
  });

  it('downloads again when the copy on disk is damaged', async () => {
    mockFiles.set(CACHE_URI, '{"water": {"fullInterp');
    mockFetchJSON.mockResolvedValueOnce(WATER);

    const service = loadFreshModule();
    await expect(service.loadExtendedSymbolContent('en')).resolves.toEqual(WATER);
    expect(mockFetchJSON).toHaveBeenCalledTimes(1);
  });
});
