const mockRead = jest.fn();
const mockWrite = jest.fn();
jest.mock('@/shared/storage/preferences', () => ({
  getPendingAuthReturn: () => mockRead(),
  savePendingAuthReturn: (value: string) => mockWrite(value),
}));

// Dreamer's return table run through the shared normalizer (moved from
// shared/auth/__tests__/returnIntent.test.ts, same setup).
describe('authentication return intent', () => {
  let intent: typeof import('@/shared/auth/returnIntent');
  let dreamer: typeof import('@/apps/dreamer/core/authReturnRoutes');
  beforeEach(() => {
    jest.resetModules();
    mockRead.mockReset().mockResolvedValue(null);
    mockWrite.mockReset().mockResolvedValue(undefined);
    intent = require('@/shared/auth/returnIntent');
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

  it('rejects every Dreamer return when no app registered its routes (Lucid)', () => {
    jest.resetModules();
    const unregistered: typeof import('@/shared/auth/returnIntent') = require('@/shared/auth/returnIntent');
    for (const [value] of DREAMER_ACCEPTED) {
      expect(unregistered.normalizeAuthReturnDestination(value)).toBeNull();
    }
  });

  it('observes a return through Dreamer\'s tab group only', () => {
    const pending = { destination: '/journal', createdAt: Date.now() };
    expect(intent.isAuthReturnObserved(pending, '/(tabs)/journal', {})).toBe(true);
    expect(intent.isAuthReturnObserved(pending, '/journal', {})).toBe(true);
    expect(intent.isAuthReturnObserved(pending, '/(tab)/journal', {})).toBe(false);
    expect(intent.isAuthReturnObserved(pending, '/(tabs)/(tabs)/journal', {})).toBe(false);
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
});
