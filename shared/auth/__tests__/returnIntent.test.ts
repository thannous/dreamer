const mockRead = jest.fn();
const mockWrite = jest.fn();
jest.mock('@/shared/storage/preferences', () => ({
  getPendingAuthReturn: () => mockRead(),
  savePendingAuthReturn: (value: string) => mockWrite(value),
}));

describe('authentication return intent', () => {
  let intent: typeof import('../returnIntent');
  let dreamer: typeof import('@/apps/dreamer/core/authReturnRoutes');
  beforeEach(() => {
    jest.resetModules();
    mockRead.mockReset().mockResolvedValue(null);
    mockWrite.mockReset().mockResolvedValue(undefined);
    intent = require('../returnIntent');
    dreamer = require('@/apps/dreamer/core/authReturnRoutes');
    // Dreamer's root registers these (apps/dreamer/core/ui/DreamerRootLayout.tsx).
    intent.registerAuthReturnPaths(dreamer.DREAMER_AUTH_RETURN_PATHS, dreamer.DREAMER_AUTH_RETURN_SHAPE);
  });

  // Dreamer's accepted returns: input -> result. Lucid registers nothing and gets null for each.
  const DREAMER_ACCEPTED: [string, string][] = [
    ['/recording', '/recording'],
    ['/weekly-recap', '/weekly-recap'],
    ['/explore', '/explore'],
    ['/journal', '/journal'],
    ['/(tabs)/journal', '/journal'],
    ['/(tabs)/explore', '/explore'],
    ['/journal/42', '/journal/42'],
    ['/dream-chat/42', '/dream-chat/42'],
    ['/(tabs)/journal/42', '/journal/42'],
    ['/journal/9007199254740991', '/journal/9007199254740991'],
    ['/journal/42?remoteId=7', '/journal/42?remoteId=7'],
    ['/journal/42?clientRequestId=request-1', '/journal/42?clientRequestId=request-1'],
    [
      '/dream-chat/1700000000000?remoteId=42&clientRequestId=request-1&category=symbols&mode=free&messageId=message-3',
      '/dream-chat/1700000000000?remoteId=42&clientRequestId=request-1&category=symbols&mode=free&messageId=message-3',
    ],
  ];

  it.each(DREAMER_ACCEPTED)('accepts Dreamer\'s return %s as %s', (value, expected) => {
    expect(intent.normalizeAuthReturnDestination(value)).toBe(expected);
  });

  it.each([
    // Trailing slashes and extra or missing segments.
    '/recording/', '/journal/', '/journal/42/', '/journal/42/extra', '/dream-chat', '/dream-chat/',
    // Screen names that almost match, in case or by prefix, or percent-encoded.
    '/journals/42', '/xjournal/42', '/journal-x/42', '/Journal/42', '/dream-chats/42', '/%6Aournal/42',
    // Ids that almost match.
    '/journal/042', '/journal/-1', '/journal/4e2', '/journal/42.0', '/journal/%34%32', '/journal/abc',
    // Groups that almost match.
    '/(tabs)', '/(tabs)/', '/(tabs)journal', '/(tab)/journal', '/(TABS)/journal', '/(tabs)/(tabs)/journal',
    '/(tabs)/settings', '/%28tabs%29/journal',
    // A query outside a dream, or a key or value outside the identity params.
    '/journal?remoteId=1', '/(tabs)/journal?remoteId=1', '/explore?mode=free',
    '/journal/42?remoteid=7', '/journal/42?remoteId=07', '/journal/42?remoteId=abc', '/journal/42?saved=1',
    '/journal/42?constructor=x', '/journal/42?__proto__=x', '/journal/42?toString=x', '/journal/42?hasOwnProperty=x',
    '/journal/42?mode=', '/journal/42?mode=a%20b', '/journal/42?mode=a%2Fb', `/journal/42?mode=${'a'.repeat(129)}`,
    // Other apps' routes.
    '/lucid/account', '/lucid/(tabs)/settings', '/settings',
  ])('rejects the look-alike %s', (value) => {
    expect(intent.normalizeAuthReturnDestination(value)).toBeNull();
  });

  it('accepts a 128-character token and a safe-integer remote id at the limit', () => {
    const token = 'a'.repeat(128);
    expect(intent.normalizeAuthReturnDestination(`/journal/42?mode=${token}`)).toBe(`/journal/42?mode=${token}`);
    expect(intent.normalizeAuthReturnDestination('/journal/42?remoteId=9007199254740991')).toBe('/journal/42?remoteId=9007199254740991');
    expect(intent.normalizeAuthReturnDestination('/journal/42?remoteId=9007199254740992')).toBeNull();
  });

  it('rejects every Dreamer return when no app registered its routes (Lucid)', () => {
    jest.resetModules();
    const unregistered: typeof import('../returnIntent') = require('../returnIntent');
    for (const [value] of DREAMER_ACCEPTED) {
      expect(unregistered.normalizeAuthReturnDestination(value)).toBeNull();
    }
  });

  it('accepts no dream, group or query when an app registers only paths', () => {
    intent.registerAuthReturnPaths(['/journal']);
    expect(intent.normalizeAuthReturnDestination('/journal')).toBe('/journal');
    for (const value of ['/journal/42', '/dream-chat/42', '/(tabs)/journal', '/journal/42?remoteId=7']) {
      expect(intent.normalizeAuthReturnDestination(value)).toBeNull();
    }
  });

  it('observes a return through Dreamer\'s tab group only', () => {
    const pending = { destination: '/journal', createdAt: Date.now() };
    expect(intent.isAuthReturnObserved(pending, '/(tabs)/journal', {})).toBe(true);
    expect(intent.isAuthReturnObserved(pending, '/journal', {})).toBe(true);
    expect(intent.isAuthReturnObserved(pending, '/(tab)/journal', {})).toBe(false);
    expect(intent.isAuthReturnObserved(pending, '/(tabs)/(tabs)/journal', {})).toBe(false);
  });

  it.each(['/recording', '/weekly-recap', '/explore', '/journal', '/(tabs)/journal', '/journal/42?remoteId=7'])(
    'accepts the registered or dream return %s', (value) => {
      expect(intent.normalizeAuthReturnDestination(value)).toBe(value.replace('/(tabs)', ''));
    });

  it('rejects every destination, dreams included, when no app registered its paths', async () => {
    jest.resetModules();
    const unregistered: typeof import('../returnIntent') = require('../returnIntent');
    for (const value of ['/recording', '/journal', '/journal/42']) {
      expect(unregistered.normalizeAuthReturnDestination(value)).toBeNull();
    }
    mockRead.mockResolvedValue(JSON.stringify({ destination: '/journal/42', createdAt: Date.now() }));
    await unregistered.restoreAuthReturnIntent();
    expect(unregistered.getAuthReturnSnapshot().intent).toBeNull();
    await expect(unregistered.requestAuthReturn('/journal/42')).rejects.toThrow('Invalid auth return destination');
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it('accepts only the registered paths besides dreams', () => {
    intent.registerAuthReturnPaths(['/explore']);
    expect(intent.normalizeAuthReturnDestination('/explore')).toBe('/explore');
    expect(intent.normalizeAuthReturnDestination('/recording')).toBeNull();
  });

  it.each([
    'https://evil.example/journal/42', '//evil.example/journal/42', '/auth/callback',
    '/settings', '/journal/0', '/journal/9007199254740992', '/journal/42?remoteId=0',
    '/journal/42?remoteId=7&remoteId=8', '/journal/42?next=analyze', '/journal/42#token',
    '/journal/42?clientRequestId=a%2Fb', '/journal/42?remoteId=7&redirect=https://evil.example',
  ])('rejects unsafe or ambiguous return %s', (value) => {
    expect(intent.normalizeAuthReturnDestination(value)).toBeNull();
  });

  it('retains stable dream identity and chat position while excluding side effects', () => {
    expect(dreamer.dreamAuthReturnDestination('dream-chat', {
      id: '1700000000000', remoteId: '42', clientRequestId: 'request-1', mode: 'free', messageId: 'message-3', saved: '1',
    })).toBe('/dream-chat/1700000000000?remoteId=42&clientRequestId=request-1&mode=free&messageId=message-3');
    expect(dreamer.dreamAuthReturnDestination('journal', { id: ['42', '43'] })).toBeNull();
    expect(dreamer.dreamAuthReturnDestination('journal', { messageId: 'm-1', category: 'symbols', id: '42', remoteId: '7' }))
      .toBe('/journal/42?remoteId=7&category=symbols&messageId=m-1');
    expect(dreamer.dreamAuthReturnDestination('journal', { id: '42', remoteId: 7 })).toBeNull();
  });

  it('restores a bounded intent across process recreation', async () => {
    const saved = { destination: '/journal/1700000000000?remoteId=42', createdAt: Date.now() };
    mockRead.mockResolvedValue(JSON.stringify(saved));
    await intent.restoreAuthReturnIntent();
    expect(intent.getAuthReturnSnapshot()).toEqual({ ready: true, intent: saved });
    expect(mockWrite).not.toHaveBeenCalled();
    expect(intent.parseAuthReturnIntent(JSON.stringify(saved), saved.createdAt + intent.AUTH_RETURN_TTL_MS)).toBeNull();
    expect(intent.parseAuthReturnIntent(JSON.stringify(saved), saved.createdAt - 1)).toBeNull();
  });

  it('does not publish an intent until durable storage accepts it', async () => {
    await intent.restoreAuthReturnIntent();
    mockWrite.mockRejectedValueOnce(new Error('disk unavailable'));
    await expect(intent.requestAuthReturn('/journal/42')).rejects.toThrow('disk unavailable');
    expect(intent.getAuthReturnSnapshot().intent).toBeNull();
  });

  it('does not delete anything when restoration fails', async () => {
    mockRead.mockRejectedValueOnce(new Error('disk unavailable'));
    await expect(intent.restoreAuthReturnIntent()).rejects.toThrow('disk unavailable');
    expect(mockWrite).not.toHaveBeenCalled();
    expect(intent.getAuthReturnSnapshot().ready).toBe(true);
  });

  it('acknowledges once and never clears a newer request with an older completion', async () => {
    await intent.restoreAuthReturnIntent();
    await intent.requestAuthReturn('/journal/42');
    const first = intent.getAuthReturnSnapshot().intent!;
    const replacement = intent.requestAuthReturn('/journal/43');
    const oldCompletion = intent.completeAuthReturn(first);
    await Promise.all([replacement, oldCompletion]);
    const second = intent.getAuthReturnSnapshot().intent!;
    expect(second.destination).toBe('/journal/43');
    mockWrite.mockClear();
    await Promise.all([intent.completeAuthReturn(second), intent.completeAuthReturn(second)]);
    expect(mockWrite).toHaveBeenCalledTimes(1);
    expect(mockWrite).toHaveBeenCalledWith('null');
    expect(intent.getAuthReturnSnapshot().intent).toBeNull();
  });

  it('does not acknowledge the same path with a different dream identity', () => {
    const pending = { destination: '/journal/1700000000000?remoteId=42', createdAt: Date.now() };
    expect(intent.isAuthReturnObserved(pending, '/journal/1700000000000', { remoteId: '43' })).toBe(false);
    expect(intent.isAuthReturnObserved(pending, '/journal/1700000000000', { remoteId: '42' })).toBe(true);
  });
});
