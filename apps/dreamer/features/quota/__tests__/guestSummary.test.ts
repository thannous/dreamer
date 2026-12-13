import { describe, expect, it, jest } from '@jest/globals';
import type { QuotaStatus } from '@/apps/dreamer/core/types';
import { getTranslator, loadTranslations } from '@/shared/i18n/i18n';
import { getGuestQuotaSummary, guestBalanceText } from '../guestSummary';

const guest = (remaining: number, guestQuotaResetsAt?: string): QuotaStatus => ({
  tier: 'guest',
  canAnalyze: remaining > 0,
  canExplore: true,
  guestQuotaResetsAt,
  usage: {
    analysis: { used: 2 - remaining, limit: 2, remaining },
    exploration: { used: 0, limit: null, remaining: null },
    messages: { used: 0, limit: 10, remaining: 10 },
  },
});

describe('shared guest allowance in Trends, the journal and Plus', () => {
  it('uses the server balance and date across the renewal, never a forecast', async () => {
    await loadTranslations('fr');
    const text = (status: QuotaStatus | null) => guestBalanceText(getGuestQuotaSummary(status, 'fr-FR'), getTranslator('fr'));
    jest.useFakeTimers({ now: new Date('2026-12-31T23:59:59Z') });
    try {
      const exhausted = guest(0, '2027-01-01T00:00:00Z');
      expect(text(exhausted)).toBe('Analyses restantes · 0 sur 2 · Renouvellement le 1er janvier');
      jest.advanceTimersByTime(1000);
      expect(text(exhausted)).toBe('Analyses restantes · 0 sur 2');
      expect(text(guest(2, '2027-02-01T00:00:00Z'))).toBe('Analyses restantes · 2 sur 2 · Renouvellement le 1er février');
      expect(text(guest(1))).toBe('Analyses restantes · 1 sur 2');
      expect(text({ ...exhausted, guestBootstrapStatus: 'degraded' })).toBeNull();
      expect(text(null)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});
