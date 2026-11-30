import {
  LUCID_PLUS_CURRENT_BENEFIT_IDS,
  LUCID_PLUS_PAYWALL_FREE_FEATURE_IDS,
  canStartLucidDreamRehearsal,
  getLucidPlusFeatureAccess,
  isLucidPlusFeatureAlwaysFree,
  listLucidPlusPaywallItems,
  resolveLucidAdditionalDreamRehearsalAccess,
} from '@/apps/lucid/core/lib/plusEntitlements';

describe('Lucid Plus entitlement matrix', () => {
  it('keeps safety, night stop, export, delete and accessibility always free', () => {
    expect(getLucidPlusFeatureAccess('safety')).toBe('always_free');
    expect(getLucidPlusFeatureAccess('night_stop')).toBe('always_free');
    expect(getLucidPlusFeatureAccess('export')).toBe('always_free');
    expect(getLucidPlusFeatureAccess('delete')).toBe('always_free');
    expect(getLucidPlusFeatureAccess('accessibility')).toBe('always_free');
    for (const id of ['safety', 'night_stop', 'export', 'delete', 'accessibility'] as const) {
      expect(isLucidPlusFeatureAlwaysFree(id)).toBe(true);
    }
  });

  it('never gates the atlas, its grouping, sources or deletion', () => {
    for (const id of ['dream_atlas', 'dream_atlas_grouping', 'dream_atlas_sources', 'dream_atlas_delete'] as const) {
      expect(isLucidPlusFeatureAlwaysFree(id)).toBe(true);
      // The paywall must never sell an atlas capability as a Plus benefit.
      expect(LUCID_PLUS_CURRENT_BENEFIT_IDS).not.toContain(id);
    }
  });

  it('gates only additional immersive rehearsal among Lucid scene work', () => {
    expect(getLucidPlusFeatureAccess('first_immersive_rehearsal')).toBe('always_free');
    expect(LUCID_PLUS_PAYWALL_FREE_FEATURE_IDS).toContain('first_immersive_rehearsal');
    expect(LUCID_PLUS_CURRENT_BENEFIT_IDS).not.toContain('first_immersive_rehearsal');

    expect(getLucidPlusFeatureAccess('additional_immersive_rehearsal')).toBe('plus_only');
    expect(LUCID_PLUS_CURRENT_BENEFIT_IDS).toContain('additional_immersive_rehearsal');
    expect(LUCID_PLUS_PAYWALL_FREE_FEATURE_IDS).not.toContain('additional_immersive_rehearsal');
  });

  it('lists paywall items in the requested ID order with their own labels', () => {
    const labels = {
      additional_immersive_rehearsal: 'More rehearsals',
      expanded_trends_comparisons: 'Trends',
      premium_interpretation: 'Interpretation',
      shared_account_entitlement: 'Shared',
    };
    expect(
      listLucidPlusPaywallItems(['premium_interpretation', 'additional_immersive_rehearsal'] as const, labels)
    ).toEqual([
      { id: 'premium_interpretation', label: 'Interpretation' },
      { id: 'additional_immersive_rehearsal', label: 'More rehearsals' },
    ]);
  });
});

describe('additional dream rehearsal access', () => {
  const base = {
    subscriptionStatus: { tier: 'free' as const, isActive: false },
    loading: false,
    requiresAuth: true,
    completionCount: 0,
    currentSession: null,
    salesEnabled: true,
  };

  it('allows a guest preview when no rehearsal has been completed', () => {
    expect(resolveLucidAdditionalDreamRehearsalAccess(base)).toEqual({
      status: 'allowed',
      reason: 'preview',
    });
    expect(
      canStartLucidDreamRehearsal(resolveLucidAdditionalDreamRehearsalAccess(base))
    ).toBe(true);
  });

  it('allows the first scene even when authenticated status is unknown', () => {
    expect(
      resolveLucidAdditionalDreamRehearsalAccess({
        ...base,
        requiresAuth: false,
        loading: true,
        subscriptionStatus: null,
        completionCount: 0,
      })
    ).toEqual({ status: 'allowed', reason: 'preview' });
  });

  it('never starts a second free rehearsal from a completed guest or known-free account', () => {
    expect(
      resolveLucidAdditionalDreamRehearsalAccess({
        ...base,
        completionCount: 1,
        currentSession: { status: 'completed' },
      })
    ).toEqual({ status: 'upgrade_required' });

    expect(
      resolveLucidAdditionalDreamRehearsalAccess({
        ...base,
        requiresAuth: false,
        completionCount: 1,
      })
    ).toEqual({ status: 'upgrade_required' });
  });

  it('keeps every rehearsal open when a caller omits salesEnabled while Plus is not sold', () => {
    const { salesEnabled: _salesEnabled, ...withoutSalesFlag } = base;
    const access = resolveLucidAdditionalDreamRehearsalAccess({
      ...withoutSalesFlag,
      completionCount: 3,
    });
    expect(access).toEqual({ status: 'allowed', reason: 'free_launch' });
    expect(canStartLucidDreamRehearsal(access)).toBe(true);
  });

  it('lets Plus start after the preview', () => {
    const access = resolveLucidAdditionalDreamRehearsalAccess({
      ...base,
      requiresAuth: false,
      completionCount: 1,
      subscriptionStatus: { tier: 'plus', isActive: true },
    });
    expect(access).toEqual({ status: 'allowed', reason: 'plus' });
    expect(canStartLucidDreamRehearsal(access)).toBe(true);
  });

  it('always resumes an in-progress session even if the right later changes', () => {
    for (const status of ['active', 'paused', 'interrupted'] as const) {
      expect(
        resolveLucidAdditionalDreamRehearsalAccess({
          ...base,
          completionCount: 4,
          currentSession: { status },
          subscriptionStatus: { tier: 'free', isActive: false },
        })
      ).toEqual({ status: 'allowed', reason: 'resume' });
    }
  });

  it('checks instead of assuming Plus when authenticated status is unresolved', () => {
    expect(
      resolveLucidAdditionalDreamRehearsalAccess({
        ...base,
        requiresAuth: false,
        loading: true,
        completionCount: 1,
        subscriptionStatus: { tier: 'plus', isActive: true },
      })
    ).toEqual({ status: 'checking' });

    expect(
      resolveLucidAdditionalDreamRehearsalAccess({
        ...base,
        requiresAuth: false,
        loading: false,
        completionCount: 1,
        subscriptionStatus: null,
      })
    ).toEqual({ status: 'checking' });
  });

  it('asks for an upgrade when Plus is expired or inactive', () => {
    expect(
      resolveLucidAdditionalDreamRehearsalAccess({
        ...base,
        requiresAuth: false,
        completionCount: 1,
        subscriptionStatus: { tier: 'plus', isActive: false },
      })
    ).toEqual({ status: 'upgrade_required' });
  });
});
