import { describe, expect, it, jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PLUS_DAILY_LIMIT } from '@/constants/limits';
import {
    canRetryError,
    classifyError,
    ErrorType,
    GuestSessionError,
    GuestSessionErrorCode,
    getUserErrorMessage,
    isGuestSessionError,
    QuotaError,
    QuotaErrorCode,
    coerceQuotaError,
    SubscriptionError,
    SubscriptionErrorCode,
} from '../errors';

describe('classifyError', () => {
  it('translates guest session failures with keys the catalogs define', () => {
    const catalog = readFileSync(join(__dirname, '../../i18n/locales/fr.ts'), 'utf8');
    const translate = (key: string) => (catalog.includes(`'${key}':`) ? `fr:${key}` : key);
    const message = (code: GuestSessionErrorCode) =>
      classifyError(new GuestSessionError(code), translate).userMessage;

    expect(message(GuestSessionErrorCode.PLATFORM_UNSUPPORTED)).toBe('fr:settings.quota.reason.guest_platform_unsupported');
    expect(message(GuestSessionErrorCode.EXPIRED)).toBe('fr:error.guest_session');
    expect(message(GuestSessionErrorCode.QUOTA_UNAVAILABLE)).toBe('fr:settings.quota.reason.guest_quota_unavailable');
    expect(message(GuestSessionErrorCode.UNAVAILABLE)).toBe('fr:settings.quota.reason.guest_quota_unavailable');
  });

  it('explains the Plus requirement without offering to retry a refused reanalysis', () => {
    const error = Object.assign(new Error('Analysis state conflict'), { status: 409,
      body: { code: 'ANALYSIS_ALREADY_COMPLETE' } });
    const translate = jest.fn((key: string) => key === 'error.reanalysis_requires_plus' ? 'Plus required; previous reading preserved' : key);
    expect(classifyError(error, translate)).toMatchObject({ type: ErrorType.CLIENT,
      userMessage: 'Plus required; previous reading preserved', canRetry: false });
    expect(classifyError(error).userMessage).toContain('Noctalia Plus');
  });

  // The server refuses AI routes to an account without an email once its Plus has ended.
  it('tells a lapsed account without an email how to continue, in every catalog, without a retry', () => {
    const error = Object.assign(new Error('HTTP 403'), { status: 403,
      body: { code: 'SILENT_ACCOUNT_PLUS_REQUIRED', error: 'Noctalia Plus or a free account is required' } });
    for (const lang of ['en', 'fr', 'de', 'es', 'it', 'pt']) {
      const catalog = readFileSync(join(__dirname, `../../i18n/locales/${lang}.ts`), 'utf8');
      const translate = (key: string) => (catalog.includes(`'${key}':`) ? `${lang}:${key}` : key);
      expect(classifyError(error, translate)).toMatchObject({ type: ErrorType.CLIENT,
        userMessage: `${lang}:error.silent_account_plus_required`, canRetry: false });
    }
  });

  it('should classify network errors correctly', () => {
    const error = new Error('Network request failed');
    const result = classifyError(error);
    
    expect(result.type).toBe(ErrorType.NETWORK);
    expect(result.canRetry).toBe(true);
  });

  it('should classify fetch failed errors as network', () => {
    const error = new Error('Failed to fetch data');
    const result = classifyError(error);
    
    expect(result.type).toBe(ErrorType.NETWORK);
  });

  it('should classify timeout errors correctly', () => {
    const error = new Error('Request timeout exceeded');
    const result = classifyError(error);
    
    expect(result.type).toBe(ErrorType.TIMEOUT);
    expect(result.canRetry).toBe(true);
  });

  it('should classify aborted requests as timeout', () => {
    const error = new Error('Request was aborted');
    const result = classifyError(error);
    
    expect(result.type).toBe(ErrorType.TIMEOUT);
  });

  it('should classify rate limit errors correctly', () => {
    const error = new Error('HTTP 429 Too Many Requests');
    const result = classifyError(error);
    
    expect(result.type).toBe(ErrorType.RATE_LIMIT);
    expect(result.canRetry).toBe(true);
  });

  it('should classify server errors correctly', () => {
    const error = new Error('HTTP 500 Internal Server Error');
    const result = classifyError(error);
    
    expect(result.type).toBe(ErrorType.SERVER);
    expect(result.canRetry).toBe(true);
  });

  it('should classify client errors correctly', () => {
    const error = new Error('HTTP 400 Bad Request');
    const result = classifyError(error);
    
    expect(result.type).toBe(ErrorType.CLIENT);
    expect(result.canRetry).toBe(false);
  });

  it('should classify HTTP 408 status as timeout', () => {
    const error = Object.assign(new Error('HTTP 408 Request Timeout'), { status: 408 });
    const result = classifyError(error);

    expect(result.type).toBe(ErrorType.TIMEOUT);
    expect(result.canRetry).toBe(true);
  });

  it('should classify HTTP 429 status as rate limit', () => {
    const error = Object.assign(new Error('HTTP 429 Too Many Requests'), { status: 429 });
    const result = classifyError(error);

    expect(result.type).toBe(ErrorType.RATE_LIMIT);
    expect(result.canRetry).toBe(true);
  });

  it('classifies a per-dream chat safety limit separately from burst rate limiting', () => {
    const error = Object.assign(new Error('HTTP 429 Too Many Requests'), {
      status: 429,
      body: { code: 'QUOTA_MESSAGE_LIMIT_REACHED' },
    });

    const result = classifyError(error);

    expect(result.type).toBe(ErrorType.CLIENT);
    expect(result.canRetry).toBe(false);
    expect(result.userMessage).toContain('chat safety limit');
  });

  it('classifies exhausted interpretations separately from burst rate limiting', () => {
    const error = Object.assign(new Error('HTTP 429 Too Many Requests'), {
      status: 429,
      body: {
        code: 'QUOTA_EXCEEDED',
        usage: { analysis: { used: 2, limit: 2 } },
      },
    });

    const result = classifyError(error);

    expect(result.type).toBe(ErrorType.CLIENT);
    expect(result.canRetry).toBe(false);
    expect(result.userMessage).toContain('included interpretations');
  });

  it('tells a Plus account past its daily ceiling to come back tomorrow, never to retry in a moment', () => {
    const analysis = classifyError(Object.assign(new Error('HTTP 429 Too Many Requests'), {
      status: 429,
      body: { code: 'DAILY_ANALYSIS_LIMIT', dailyLimit: 10, retryAfter: 3600 },
    }));
    expect(analysis.type).toBe(ErrorType.CLIENT);
    expect(analysis.canRetry).toBe(false);
    expect(analysis.userMessage).toBe(
      'You started 10 analyses in 24 hours, the limit that protects Noctalia from abuse. Your dream stays saved, and you can analyze it by tomorrow.'
    );

    const t = jest.fn((key: string, params?: Record<string, string | number>) => `${key}:${params?.limit}`);
    const image = classifyError(Object.assign(new Error('HTTP 429 Too Many Requests'), {
      status: 429,
      body: { code: 'DAILY_IMAGE_LIMIT' },
    }), t);
    expect(image.canRetry).toBe(false);
    expect(image.userMessage).toBe('error.daily_image_limit:10');
  });

  it('tells an account past a daily AI budget that the help comes back tomorrow, without a retry', () => {
    const result = classifyError(Object.assign(new Error('HTTP 429 Too Many Requests'), {
      status: 429,
      body: { error: 'Daily AI limit reached', code: 'AI_DAILY_LIMIT', dailyLimit: 30, retryAfter: 3600 },
    }));
    expect(result.type).toBe(ErrorType.CLIENT);
    expect(result.canRetry).toBe(false);
    expect(result.userMessage).toBe(
      'You reached today’s limit that protects Noctalia from abuse. This feature will be available again by tomorrow, and your dreams stay saved.'
    );
  });

  it('names the same Plus daily ceiling as the server', () => {
    const server = readFileSync(join(__dirname, '../../../supabase/functions/api/lib/plusDailyLimits.ts'), 'utf8');
    expect(server).toContain(`PLUS_DAILY_LIMITS = { analysis: ${PLUS_DAILY_LIMIT}, image: ${PLUS_DAILY_LIMIT} }`);
  });

  it('should classify HTTP 503 status as server error', () => {
    const error = Object.assign(new Error('HTTP 503 Service Unavailable'), { status: 503 });
    const result = classifyError(error);

    expect(result.type).toBe(ErrorType.SERVER);
    expect(result.canRetry).toBe(true);
  });

  it('should classify nested owner agent limit errors with a user-facing message', () => {
    const error = Object.assign(new Error('HTTP 400 Bad Request'), {
      status: 400,
      body: {
        error: {
          code: 'OWNER_AGENT_LIMIT_REACHED',
          message: 'Owner agent limit reached',
          details: {
            owner_agent_limit: 3,
          },
        },
      },
    });
    const result = classifyError(error);

    expect(result.type).toBe(ErrorType.CLIENT);
    expect(result.canRetry).toBe(false);
    expect(result.userMessage).toBe(
      'You have reached the maximum number of saved keys (3). Delete one before adding another.'
    );
  });

  it('should classify unknown errors correctly', () => {
    const error = new Error('Something unexpected happened');
    const result = classifyError(error);
    
    expect(result.type).toBe(ErrorType.UNKNOWN);
    expect(result.canRetry).toBe(true);
  });

  it('should preserve original error', () => {
    const error = new Error('Test error');
    const result = classifyError(error);
    
    expect(result.originalError).toBe(error);
    expect(result.message).toBe('Test error');
  });

  it('should classify degraded guest platform support as a client error', () => {
    const error = new GuestSessionError(GuestSessionErrorCode.PLATFORM_UNSUPPORTED);
    const result = classifyError(error);

    expect(result.type).toBe(ErrorType.CLIENT);
    expect(result.canRetry).toBe(false);
    expect(result.userMessage).toContain('not available on this platform');
  });
});

describe('classifyError with i18n', () => {
  it('should use translation function when provided', () => {
    const mockTranslate = jest.fn().mockReturnValue('Translated network error');
    const error = new Error('Network request failed');
    
    const result = classifyError(error, mockTranslate);
    
    expect(mockTranslate).toHaveBeenCalledWith('error.network');
    expect(result.userMessage).toBe('Translated network error');
  });

  it('should fall back to default message when translation returns key', () => {
    const mockTranslate = jest.fn().mockImplementation((key: string) => key);
    const error = new Error('Network request failed');
    
    const result = classifyError(error, mockTranslate);
    
    expect(result.userMessage).toBe('No internet connection. Please check your network and try again.');
  });

  it('should translate timeout errors', () => {
    const mockTranslate = jest.fn().mockReturnValue('Délai dépassé');
    const error = new Error('Request timeout');
    
    const result = classifyError(error, mockTranslate);
    
    expect(mockTranslate).toHaveBeenCalledWith('error.timeout');
    expect(result.userMessage).toBe('Délai dépassé');
  });

  it('should translate rate limit errors', () => {
    const mockTranslate = jest.fn().mockReturnValue('Trop de requêtes');
    const error = new Error('HTTP 429');
    
    const result = classifyError(error, mockTranslate);
    
    expect(mockTranslate).toHaveBeenCalledWith('error.rate_limit');
    expect(result.userMessage).toBe('Trop de requêtes');
  });

  it('should pass owner-agent limit placeholders to translation', () => {
    const mockTranslate = jest.fn().mockImplementation((key: string) => key);
    const error = Object.assign(new Error('HTTP 400 Bad Request'), {
      status: 400,
      body: {
        error: {
          code: 'OWNER_AGENT_LIMIT_REACHED',
          details: {
            owner_agent_limit: 3,
          },
        },
      },
    });

    const result = classifyError(error, mockTranslate);

    expect(mockTranslate).toHaveBeenCalledWith('error.owner_agent_limit_reached', { limit: 3 });
    expect(result.userMessage).toBe(
      'You have reached the maximum number of saved keys (3). Delete one before adding another.'
    );
  });
});

describe('isGuestSessionError', () => {
  it('should return true for guest session error response', () => {
    const error = Object.assign(new Error('Unauthorized'), {
      status: 401,
      body: { error: 'guest session missing' },
    });

    expect(isGuestSessionError(error)).toBe(true);
  });

  it('should return true for nested guest session error response', () => {
    const error = Object.assign(new Error('Unauthorized'), {
      status: 401,
      body: {
        error: {
          message: 'Guest session missing integrity token',
        },
      },
    });

    expect(isGuestSessionError(error)).toBe(true);
  });

  it('should return false for non-guest errors', () => {
    const error = Object.assign(new Error('Unauthorized'), {
      status: 401,
      body: { error: 'invalid token' },
    });

    expect(isGuestSessionError(error)).toBe(false);
  });
});

describe('getUserErrorMessage', () => {
  it('should return user-friendly message', () => {
    const error = new Error('Network failed');
    const message = getUserErrorMessage(error);
    
    expect(message).toBe('No internet connection. Please check your network and try again.');
  });

  it('should not leak raw error details for unknown errors', () => {
    const error = new Error('Sensitive stack detail');
    const message = getUserErrorMessage(error);

    expect(message).toBe('An unexpected error occurred.');
  });

  it('should use translation function when provided', () => {
    const mockTranslate = jest.fn().mockReturnValue('Pas de connexion');
    const error = new Error('Network failed');
    
    const message = getUserErrorMessage(error, mockTranslate);
    
    expect(message).toBe('Pas de connexion');
  });
});

describe('canRetryError', () => {
  it('should return true for network errors', () => {
    const error = new Error('Network failed');
    expect(canRetryError(error)).toBe(true);
  });

  it('should return false for client errors', () => {
    const error = new Error('HTTP 400 Bad Request');
    expect(canRetryError(error)).toBe(false);
  });
});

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

describe('SubscriptionError', () => {
  it('should create error with correct code', () => {
    const error = new SubscriptionError(SubscriptionErrorCode.PURCHASE_FAILED);

    expect(error.code).toBe(SubscriptionErrorCode.PURCHASE_FAILED);
    expect(error.name).toBe('SubscriptionError');
  });

  it('should generate default message for PURCHASE_FAILED', () => {
    const error = new SubscriptionError(SubscriptionErrorCode.PURCHASE_FAILED);

    expect(error.userMessage).toContain('Payment failed');
  });

  it('should generate default message for RESTORE_FAILED', () => {
    const error = new SubscriptionError(SubscriptionErrorCode.RESTORE_FAILED);

    expect(error.userMessage).toContain('could not restore');
  });

  it('should generate default message for NOT_ELIGIBLE', () => {
    const error = new SubscriptionError(SubscriptionErrorCode.NOT_ELIGIBLE);

    expect(error.userMessage).toContain('not eligible');
  });

  it('should generate default message for NOT_AVAILABLE', () => {
    const error = new SubscriptionError(SubscriptionErrorCode.NOT_AVAILABLE);

    expect(error.userMessage).toContain('not available');
  });

  it('should allow custom user message', () => {
    const customMessage = 'Custom subscription error';
    const error = new SubscriptionError(SubscriptionErrorCode.PURCHASE_FAILED, customMessage);

    expect(error.userMessage).toBe(customMessage);
    expect(error.message).toBe(customMessage);
  });
});

// Actual /chat payloads: exploration returns code, message quota returns error.
it.each([
  { code: 'QUOTA_EXPLORATION_LIMIT_REACHED' },
  { error: 'QUOTA_MESSAGE_LIMIT_REACHED' },
])('does not advise waiting and retrying for a durable chat quota: %j', (body: { code?: string; error?: string }) => {
  const error = Object.assign(new Error('HTTP 429 Too Many Requests'), { status: 429, body });
  const result = classifyError(error);
  expect(result.canRetry).toBe(false);
  expect(result.type).toBe(ErrorType.CLIENT);
  expect(result.userMessage).toContain('remain');
});


describe('provider availability messages', () => {
  it.each(['ANALYSIS_PROVIDER_UNAVAILABLE', 'ANALYSIS_PROVIDER_OVERLOADED', 'ANALYSIS_TIMEOUT'])('%s stays retryable and has a complete message', (code: string) => {
    for (const error of [Object.assign(new Error('job failed'), { code }),
      Object.assign(new Error('HTTP 503'), { status: 503, body: { code } })]) {
      expect(classifyError(error)).toEqual(expect.objectContaining({ canRetry: true,
        userMessage: 'The analysis service is temporarily unavailable. Try again in a few moments.' }));
    }
  });
  it.each(['en', 'fr', 'de', 'es', 'it', 'pt'])('defines the complete unavailable message in %s', (lang: string) => {
    const source = readFileSync(join(__dirname, '../../i18n/locales', `${lang}.ts`), 'utf8');
    expect(source).toMatch(/'error.provider_unavailable': '[^']{20,}'/);
  });
});


it.each(['ANALYSIS_REQUEST_REJECTED', 'ANALYSIS_TRANSCRIPT_CHANGED', 'DREAM_NOT_FOUND', 'ANALYSIS_ACCESS_DENIED', '42501'])('never retries request-state failure %s even behind HTTP 500', (code: string) => {
  expect(classifyError(Object.assign(new Error('request failed'), { status: 500, body: { code } })).canRetry).toBe(false);
});
it.each(['AiConsentWithdrawnError', 'AbortError'])('never retries user cancellation %s', (name: string) => {
  expect(classifyError(Object.assign(new Error('cancelled'), { name })).canRetry).toBe(false);
});

describe('AI admission delay', () => {
  it.each(['AI_ACTOR_RATE_LIMIT', 'AI_GLOBAL_RATE_LIMIT', 'AI_ADMISSION_DENIED'])('shows %s immediately with its delay', (code: string) => {
    const error = Object.assign(new Error('HTTP 429'), { status: 429, body: { code, retryAfter: 540 } });
    const result = classifyError(error);
    expect(result.canRetry).toBe(false);
    expect(result.userMessage).toContain('540 s');
  });
});
