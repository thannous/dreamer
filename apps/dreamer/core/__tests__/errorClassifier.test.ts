import { afterEach, describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { dreamerErrorClassifier } from '@/apps/dreamer/core/errorClassifier';
import { PLUS_DAILY_LIMIT } from '@/apps/dreamer/features/quota/limits';
import { classifyError, ErrorType, setAppErrorClassifier } from '@/shared/network/errors';

const http = (status: number, body: Record<string, unknown>) =>
  Object.assign(new Error(`HTTP ${status}`), { status, body });

describe("Dreamer's error classifier", () => {
  afterEach(() => setAppErrorClassifier(null));

  it.each([
    ['FREE_IMAGE_ANALYSIS_REQUIRED', ErrorType.IMAGE_AUTHORIZATION, 'image_retry.authorization_message'],
    ['FREE_IMAGE_ANALYSIS_CLAIM_PENDING', ErrorType.IMAGE_AUTHORIZATION, 'image_retry.authorization_message'],
    ['HD_IMAGE_PLUS_REQUIRED', ErrorType.IMAGE_AUTHORIZATION, 'image_retry.authorization_message'],
    ['AI_JOB_ATTEMPTS_EXHAUSTED', ErrorType.IMAGE_EXHAUSTED, 'image_retry.exhausted_message'],
  ])('classifies the terminal image-job failure %s, never retried', (code: string, type: ErrorType, key: string) => {
    setAppErrorClassifier(dreamerErrorClassifier);
    const t = (k: string) => `t:${k}`;
    expect(classifyError(http(500, { error: { code } }), t)).toEqual(expect.objectContaining({
      type, userMessage: `t:${key}`, canRetry: false,
    }));
  });

  it('leaves other codes to the shared rules', () => {
    expect(dreamerErrorClassifier.classifyHttpCode('PENDING')).toBeNull();
    expect(dreamerErrorClassifier.classifyHttpCode('')).toBeNull();
  });

  it('names the same Plus daily ceiling as the server', () => {
    expect(dreamerErrorClassifier.defaultDailyLimit).toBe(PLUS_DAILY_LIMIT);
    const server = readFileSync(join(__dirname, '../../../../supabase/functions/api/lib/plusDailyLimits.ts'), 'utf8');
    expect(server).toContain(`PLUS_DAILY_LIMITS = { analysis: ${PLUS_DAILY_LIMIT}, image: ${PLUS_DAILY_LIMIT} }`);
  });
});
