import { QUOTAS } from '@/apps/dreamer/features/quota/limits';

describe('interpretation and chat safety limits', () => {
  it('does not expose exploration as a separate entitlement', () => {
    expect(QUOTAS.guest.exploration).toBeNull();
    expect(QUOTAS.free.exploration).toBeNull();
    expect(QUOTAS.plus.exploration).toBeNull();
  });
});
