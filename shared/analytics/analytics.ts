import { getExpoPublicEnvValue, isAnalyticsDebugEnabled, isMockModeEnabled } from '@/shared/platform/env';
import { createScopedLogger } from '@/shared/platform/logger';
import type { SubscriptionTier } from '@/shared/subscription/types';
import type { ProductAnalyticsCohort } from '@/shared/analytics/productAnalytics';

const log = createScopedLogger('[Analytics]');

export type TranscriptLengthBucket = '0_100' | '101_500' | '501_1500' | '1501_plus';
export type RecordingDurationBucket = '0_15s' | '16_60s' | '61_180s' | '181s_plus' | 'unknown';

export type AnalyticsEventMap = {
  app_session_started: {
    source: 'cold_start' | 'foreground';
  };
  onboarding_started: {
    experience_version: 2;
  };
  onboarding_step_viewed: {
    step: 'intro' | 'path';
  };
  onboarding_completed: {
    reason: 'analyze' | 'memory' | 'dictionary' | 'skip';
    experience_version: 2;
  };
  onboarding_destination_viewed: {
    destination: 'recording' | 'symbol_dictionary';
    path: 'analyze' | 'memory' | 'dictionary' | 'skip';
  };
  dream_capture_started: {
    input_mode: 'voice' | 'text';
    capture_context: 'fresh' | 'remembered';
  };
  recording_started: {
    input_mode: 'voice' | 'text';
    language: string;
    speech_available: boolean;
    offline_model_state: 'ready' | 'online_fallback' | 'unavailable' | 'unknown';
  };
  dream_save_milestone: {
    stage: 'first' | 'return_7d';
    cohort_day: number;
  };
  recording_saved: {
    input_mode: 'voice' | 'text';
    capture_context: 'fresh' | 'remembered';
    duration_bucket: RecordingDurationBucket;
    transcript_length_bucket: TranscriptLengthBucket;
  };
  recording_activation_insight_shown: {
    surface: 'draft' | 'first_dream_sheet' | 'analyze_prompt_sheet';
    capture_context: 'fresh' | 'remembered';
    transcript_length_bucket: TranscriptLengthBucket;
    language: string;
  };
  analysis_started: {
    source: 'recording_flow' | 'journal_detail' | 'retry' | 'unknown';
    tier: SubscriptionTier;
    guest_status: 'guest' | 'signed_in';
  };
  analysis_completed: {
    duration_ms_bucket: '0_5s' | '5_15s' | '15_45s' | '45s_plus';
    generated_image: boolean;
    tier: SubscriptionTier;
  };
  analysis_offer_viewed: {
    quota_state: 'known' | 'unlimited' | 'exhausted' | 'unknown';
  };
  first_dream_next_action_selected: {
    action: 'launch_analysis' | 'view_dream' | 'later' | 'analyze_memory';
  };
  analysis_failed: {
    stage: 'offer' | 'request' | 'result';
    reason: 'network' | 'quota' | 'auth' | 'server' | 'unknown';
  };
  analysis_result_viewed: {
    source: 'recording_flow' | 'journal_detail' | 'retry' | 'unknown';
  };
  symbol_detail_viewed: {
    source: 'onboarding' | 'dictionary' | 'search' | 'guide' | 'unknown';
  };
  first_value_viewed: {
    value: 'analysis_result' | 'recording_insight' | 'symbol_detail';
    onboarding_path: 'analyze' | 'memory' | 'dictionary' | 'skip' | 'unknown';
    hours_since_onboarding_bucket: '0_1h' | '1_24h' | '24h_plus' | 'unknown';
  };
  paywall_viewed: {
    trigger: PaywallTrigger;
    tier: SubscriptionTier;
    usage_count: number | null;
    offering_id: string | null;
  };
  empty_journal_remembered_cta_clicked: {
    source: 'journal_empty_state';
  };
  journal_layout_preference_changed: {
    from: 'cards' | 'compact';
    to: 'cards' | 'compact';
    source: 'settings';
  };
  onboarding_choice_selected: {
    surface: 'app_onboarding';
    step: 'intro' | 'path';
    choice: 'continue' | 'skip' | 'analyze' | 'memory' | 'dictionary';
  };
  stats_screen_viewed: {
    tier: SubscriptionTier;
    dream_count_bucket: '0' | '1_2' | '3_9' | '10_29' | '30_plus';
    profile_readiness: 'empty' | 'seeded' | 'forming' | 'living';
  };
  stats_period_selected: {
    period: 'all' | 'week' | 'month' | 'year';
    has_results: boolean;
  };
  stats_shared: {
    period: 'all' | 'week' | 'month' | 'year';
    outcome: 'shared' | 'dismissed' | 'failed';
  };
  stats_cta_clicked: {
    cta: 'dream_profile' | 'next_best_action' | 'plus_upgrade';
    action:
      | 'add_anchor'
      | 'capture_more'
      | 'analyze_unanalyzed'
      | 'explore_more'
      | 'review_patterns'
      | 'record'
      | 'analyze'
      | 'explore'
      | 'favorite'
      | 'streak'
      | 'steady'
      | 'unlock_signals';
  };
  lucid_activation_completed: {
    goal: 'lucidity' | 'recall' | 'consistency' | 'exploration';
    experience: 'new' | 'some' | 'experienced';
    reminder_frequency: 'none' | 'low' | 'medium' | 'high';
  };
  lucid_training_completed: {
    technique: 'mild' | 'ssild' | 'wbtb';
    phase: 'day' | 'bedtime' | 'night' | 'morning';
    outcome: 'completed' | 'skipped' | 'interrupted';
    duration: 'under_5m' | '5_15m' | '15m_plus';
  };
  lucid_retention_observed: {
    week: 'week_1' | 'week_2_4' | 'week_5_plus';
    active_days: '0' | '1_2' | '3_4' | '5_7';
    status: 'active' | 'returning' | 'lapsed';
  };
  lucid_noctalia_handoff: {
    action: 'open_noctalia' | 'transfer_summary';
    outcome: 'opened' | 'fallback' | 'cancelled' | 'failed';
    transfer: 'none' | 'experiment_summary';
  };
  lucid_conversion: {
    surface: 'program' | 'paywall' | 'settings';
    action: 'viewed' | 'started' | 'completed' | 'restored';
    tier: 'free' | 'plus' | 'unknown';
  };
  paywall_plan_selected: {
    trigger: PaywallTrigger;
    plan: PurchasePlan;
    tier: SubscriptionTier;
  };
  purchase_started: {
    trigger: PaywallTrigger;
    plan: PurchasePlan;
    tier: SubscriptionTier;
  };
  purchase_completed: {
    trigger: PaywallTrigger;
    plan: PurchasePlan;
    tier: SubscriptionTier;
  };
  purchase_failed: {
    trigger: PaywallTrigger;
    plan: PurchasePlan;
    reason: PurchaseFailureReason;
  };
  restore_completed: {
    trigger: PaywallTrigger;
    outcome: 'restored' | 'nothing_to_restore' | 'cancelled' | 'failed';
  };
  paywall_dismissed: {
    trigger: PaywallTrigger;
    tier: SubscriptionTier;
    plan_selected: boolean;
  };
  reminder_prompt_action: {
    surface: 'journal_detail' | 'home';
    action: 'enabled' | 'dismissed' | 'denied';
    time_bucket: ReminderTimeBucket;
  };
  home_today_viewed: {
    state:
      | 'draft_resume'
      | 'empty'
      | 'capture_due'
      | 'continue_today'
      | 'optional_deepen'
      | 'rest';
    reason:
      | 'saved_draft'
      | 'first_use'
      | 'no_dream_today'
      | 'today_dream_unanalyzed'
      | 'today_dream_unexplored'
      | 'today_complete';
  };
  home_today_cta_clicked: {
    state:
      | 'draft_resume'
      | 'empty'
      | 'capture_due'
      | 'continue_today'
      | 'optional_deepen'
      | 'rest';
    reason:
      | 'saved_draft'
      | 'first_use'
      | 'no_dream_today'
      | 'today_dream_unanalyzed'
      | 'today_dream_unexplored'
      | 'today_complete';
    action: 'resume_recording' | 'start_capture' | 'open_dream' | 'open_journal';
  };
};

export type ReminderTimeBucket = 'before_6' | '6_7' | '7_8' | '8_9' | 'after_9' | 'unknown';

export type PurchasePlan = 'monthly' | 'annual';
export type PurchaseFailureReason = 'cancelled' | 'auth_required' | 'network' | 'store' | 'unknown';

export type AnalyticsEventName = keyof AnalyticsEventMap;
export type AnalysisSource = AnalyticsEventMap['analysis_started']['source'];

export type PaywallTrigger =
  | 'analysis_limit'
  | 'analysis_cta'
  | 'exploration_limit'
  | 'chat_limit'
  | 'image_generation'
  | 'stats_profile'
  | 'settings'
  | 'settings_quota'
  | 'restore'
  | 'direct';

export type AnalyticsProvider = {
  track: <TName extends AnalyticsEventName>(
    eventName: TName,
    properties: AnalyticsEventMap[TName]
  ) => void | Promise<void>;
};

let provider: AnalyticsProvider | null = null;
let defaultProviderConfigured = false;

export function setAnalyticsProvider(nextProvider: AnalyticsProvider | null) {
  provider = nextProvider;
  defaultProviderConfigured = true;
}

export function resetAnalyticsProviderForTesting() {
  provider = null;
  defaultProviderConfigured = false;
}

function sanitizeAnalyticsProperties(properties: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(properties).map(([key, value]) => {
      if (value == null || typeof value === 'boolean' || typeof value === 'number') {
        return [key, value];
      }
      if (typeof value === 'string') {
        return [key, value.length > 96 ? `${value.slice(0, 96)}...` : value];
      }
      return [key, '[redacted]'];
    })
  );
}

export function createDebugAnalyticsProvider(): AnalyticsProvider {
  return {
    track: (eventName, properties) => {
      log.debug('event', eventName, sanitizeAnalyticsProperties(properties as Record<string, unknown>));
    },
  };
}

export function configureAnalyticsProvider() {
  if (defaultProviderConfigured || provider) {
    return;
  }

  defaultProviderConfigured = true;

  if (isAnalyticsDebugEnabled()) {
    provider = createDebugAnalyticsProvider();
    return;
  }

  // Keep the production transport out of bundles/tests where the feature is
  // disabled. The direct env access is intentional so Expo can inline it.
  if ((process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_ENABLED ?? '').toLowerCase() === 'true') {
    provider = {
      track: async (eventName, properties) => {
        const { createProductAnalyticsProvider } = await import('@/shared/analytics/productAnalytics');
        await createProductAnalyticsProvider().track(eventName, properties);
      },
    };
    void import('@/shared/analytics/productAnalytics').then(({ initializeProductAnalytics }) =>
      initializeProductAnalytics()
    );
  }
}

export function getTranscriptLengthBucketFromLength(length: number): TranscriptLengthBucket {
  if (length <= 100) return '0_100';
  if (length <= 500) return '101_500';
  if (length <= 1500) return '501_1500';
  return '1501_plus';
}

export function getTranscriptLengthBucket(text: string): TranscriptLengthBucket {
  return getTranscriptLengthBucketFromLength(text.trim().length);
}

export function getDurationMsBucket(
  durationMs: number
): AnalyticsEventMap['analysis_completed']['duration_ms_bucket'] {
  if (durationMs <= 5000) return '0_5s';
  if (durationMs <= 15000) return '5_15s';
  if (durationMs <= 45000) return '15_45s';
  return '45s_plus';
}

export function getRecordingDurationBucket(
  durationMs: number | null | undefined
): RecordingDurationBucket {
  if (durationMs == null || !Number.isFinite(durationMs) || durationMs < 0) return 'unknown';
  if (durationMs <= 15000) return '0_15s';
  if (durationMs <= 60000) return '16_60s';
  if (durationMs <= 180000) return '61_180s';
  return '181s_plus';
}

export function getStatsDreamCountBucket(
  count: number
): AnalyticsEventMap['stats_screen_viewed']['dream_count_bucket'] {
  if (!Number.isFinite(count) || count <= 0) return '0';
  if (count <= 2) return '1_2';
  if (count <= 9) return '3_9';
  if (count <= 29) return '10_29';
  return '30_plus';
}

export function getPaywallTrigger(value: unknown): PaywallTrigger {
  if (typeof value !== 'string') return 'direct';
  const candidate = value.trim();
  switch (candidate) {
    case 'analysis_limit':
    case 'analysis_cta':
    case 'exploration_limit':
    case 'chat_limit':
    case 'image_generation':
    case 'stats_profile':
    case 'settings':
    case 'settings_quota':
    case 'restore':
    case 'direct':
      return candidate;
    default:
      return 'direct';
  }
}

export async function trackProductEvent<TName extends AnalyticsEventName>(
  eventName: TName,
  properties: AnalyticsEventMap[TName]
) {
  if (isMockModeEnabled() || getExpoPublicEnvValue('EXPO_PUBLIC_MOCK_MODE') === 'true') {
    return;
  }

  configureAnalyticsProvider();

  if (!provider) {
    return;
  }

  try {
    await provider.track(eventName, properties);
  } catch (error) {
    log.warn('track failed', eventName, error);
  }
}

/** Best-effort cohort event delivery (Dreamer: the dream-save milestone), subject to the same build and mock gates. */
export async function trackProductAnalyticsCohort<TInput>(
  cohort: ProductAnalyticsCohort<TInput>,
  input: TInput
): Promise<void> {
  if (isAnalyticsDebugEnabled() || isMockModeEnabled() || getExpoPublicEnvValue('EXPO_PUBLIC_MOCK_MODE') === 'true' ||
    (process.env.EXPO_PUBLIC_PRODUCT_ANALYTICS_ENABLED ?? '').toLowerCase() !== 'true') return;
  try {
    const analytics = await import('@/shared/analytics/productAnalytics');
    await analytics.trackProductAnalyticsCohort(cohort, input);
  } catch {
    // Optional measurement cannot block capture or expose storage/network details.
  }
}
