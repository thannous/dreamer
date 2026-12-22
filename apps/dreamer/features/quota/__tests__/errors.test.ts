import { describe, expect, it } from '@jest/globals';

import { coerceQuotaError, QuotaError, QuotaErrorCode } from '@/apps/dreamer/features/quota/errors';

describe('QuotaError', () => {
  it('coerces a typed analysis quota response even when HTTP status is 429', () => {
    const error = Object.assign(new Error('HTTP 429 Too Many Requests'), {
      status: 429,
      body: {
        code: 'QUOTA_EXCEEDED',
        tier: 'free',
        usage: { analysis: { used: 6, limit: 3 } },
      },
    });

    expect(coerceQuotaError(error, 'plus')).toEqual(expect.objectContaining({
      code: QuotaErrorCode.ANALYSIS_LIMIT_REACHED,
      tier: 'free',
      canUpgrade: true,
    }));
  });

  it.each([
    ['named only in the error', { error: 'QUOTA_MESSAGE_LIMIT_REACHED', usage: { messages: { used: 10, limit: 10 } } }],
    ['also named in the code', { error: 'QUOTA_MESSAGE_LIMIT_REACHED', code: 'QUOTA_MESSAGE_LIMIT_REACHED' }],
  ])('recognises a refused chat turn %s', (_case: string, body: Record<string, unknown>) => {
    const error = Object.assign(new Error('HTTP 429 Too Many Requests'), { status: 429, body });

    expect(coerceQuotaError(error, 'free')?.code).toBe(QuotaErrorCode.MESSAGE_LIMIT_REACHED);
  });

  it('does not take a daily pause for a used-up conversation', () => {
    const error = Object.assign(new Error('HTTP 429 Too Many Requests'), { status: 429, body: { code: 'AI_DAILY_LIMIT' } });

    expect(coerceQuotaError(error, 'free')).toBeNull();
  });

  it('should create error with correct code and tier', () => {
    const error = new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, 'guest');

    expect(error.code).toBe(QuotaErrorCode.ANALYSIS_LIMIT_REACHED);
    expect(error.tier).toBe('guest');
    expect(error.name).toBe('QuotaError');
  });

  it('should generate default message for guest analysis limit', () => {
    const error = new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, 'guest');

    expect(error.userMessage).toContain('2 included guest interpretations');
  });

  it('should generate default message for free analysis limit', () => {
    const error = new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, 'free');

    expect(error.userMessage).toContain('3 included interpretations');
    expect(error.userMessage).toContain('Plus');
  });

  it('should allow custom user message', () => {
    const customMessage = 'Custom quota message';
    const error = new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, 'guest', customMessage);

    expect(error.userMessage).toBe(customMessage);
    expect(error.message).toBe(customMessage);
  });

  it('should set canUpgrade correctly', () => {
    const guestError = new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, 'guest');
    const freeError = new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, 'free');
    const plusError = new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, 'plus');

    expect(guestError.canUpgrade).toBe(true);
    expect(freeError.canUpgrade).toBe(true);
    expect(plusError.canUpgrade).toBe(false);
  });

  describe('EXPLORATION_LIMIT_REACHED', () => {
    it('should generate message for guest exploration limit', () => {
      const error = new QuotaError(QuotaErrorCode.EXPLORATION_LIMIT_REACHED, 'guest');

      expect(error.userMessage).toContain('temporarily unavailable');
    });

    it('should generate message for free exploration limit', () => {
      const error = new QuotaError(QuotaErrorCode.EXPLORATION_LIMIT_REACHED, 'free');

      expect(error.userMessage).toContain('temporarily unavailable');
    });

    it('should generate message for Plus exploration limit', () => {
      const error = new QuotaError(QuotaErrorCode.EXPLORATION_LIMIT_REACHED, 'plus');

      expect(error.userMessage).toContain('temporarily unavailable');
    });
  });

  describe('MESSAGE_LIMIT_REACHED', () => {
    it('should generate message for guest message limit', () => {
      const error = new QuotaError(QuotaErrorCode.MESSAGE_LIMIT_REACHED, 'guest');

      expect(error.userMessage).toContain('chat safety limit');
    });

    it('should generate message for free message limit', () => {
      const error = new QuotaError(QuotaErrorCode.MESSAGE_LIMIT_REACHED, 'free');

      expect(error.userMessage).toContain('chat safety limit');
    });

    it('should generate message for Plus message limit', () => {
      const error = new QuotaError(QuotaErrorCode.MESSAGE_LIMIT_REACHED, 'plus');

      expect(error.userMessage).toContain('chat safety limit');
    });
  });

  describe('GUEST_LIMIT_REACHED', () => {
    it('should generate backward-compatible message', () => {
      const error = new QuotaError(QuotaErrorCode.GUEST_LIMIT_REACHED, 'guest');

      expect(error.userMessage).toContain('2 included guest interpretations');
    });
  });
});
