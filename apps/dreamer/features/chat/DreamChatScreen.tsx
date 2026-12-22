import type { ViewInstance, ViewStyle } from 'react-native';
import { attempt } from '@/shared/platform/attempt';
import { scheduleIdleTask } from '@/shared/platform/scheduleIdleTask';
import { resolveDreamRoute, getDreamRouteParams } from '@/apps/dreamer/core/dream/route';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { ChatComposer, type ChatComposerHandle } from '@/apps/dreamer/features/chat/ui/ChatComposer';
import { Exploration360Panel } from '@/apps/dreamer/features/chat/ui/Exploration360Panel';
import { LoadingIndicator, MessagesList } from '@/apps/dreamer/features/chat/ui/MessagesList';
import { ChatTopBar } from '@/apps/dreamer/features/chat/ui/ChatTopBar';
import { ChatDreamPage } from '@/apps/dreamer/features/chat/ui/ChatDreamPage';
import { ReplyChoices } from '@/apps/dreamer/features/chat/ui/ReplyChoices';
import { extractReplyChoices } from '@/apps/dreamer/features/chat/replyChoices';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { TABLET_BREAKPOINT, getWindowClass } from '@/shared/design/layout';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { DURATION, EASE, EASING, PressableScale, Reveal } from '@/shared/ui/motion';
import { useAuth } from '@/shared/auth/AuthContext';
import { SignInToOpenDream } from '@/apps/dreamer/features/journal/ui/SignInToOpenDream';
import { dreamAuthReturnDestination } from '@/apps/dreamer/core/authReturnRoutes';
import { ChatProvider, useKeyboardStateContext } from '@/apps/dreamer/features/chat/ChatContext';
import { useDreamsData, useDreamsActions } from '@/apps/dreamer/features/journal/DreamsContext';
import { useLanguage } from '@/shared/i18n/LanguageContext';
import { createScrollActivity, ScrollPerfProvider } from '@/apps/dreamer/core/ui/ScrollPerfContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useChatSendLock } from '@/apps/dreamer/features/chat/useChatSendLock';
import { useDreamChatSend } from '@/apps/dreamer/features/chat/useDreamChatSend';
import { useChatCategoryPrompt } from '@/apps/dreamer/features/chat/useChatCategoryPrompt';
import { chatSuggestion, type ChatSuggestion } from '@/apps/dreamer/features/chat/suggestions';
import { useQuota } from '@/apps/dreamer/features/quota/useQuota';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { requestAiConsent } from '@/apps/dreamer/core/lib/aiConsent';
import { restoreUnsentChatText } from '@/apps/dreamer/features/chat/unsentText';
import { confirmedChatDraft, setUnsentDraft } from '@/apps/dreamer/features/chat/unsentDrafts';
import { chatTurnAllowance } from '@/apps/dreamer/features/chat/send';
import { createStreamingReplyChannel } from '@/apps/dreamer/features/chat/streamingReplyChannel';
import { QUOTAS } from '@/apps/dreamer/features/quota/limits';
import { getDreamAnalysisState } from '@/apps/dreamer/features/journal/usage';
import { generateUUID } from '@/apps/dreamer/core/dream/utils';
import { isChatDebugEnabled, isMockModeEnabled } from '@/shared/platform/env';
import { AiConsentWithdrawnError, classifyError } from '@/shared/network/errors';
import { coerceQuotaError, QuotaError, QuotaErrorCode } from '@/apps/dreamer/features/quota/errors';
import { canUseExploration360Synthesis, getExploration360SynthesisStatus } from '@/apps/dreamer/features/chat/exploration360';
import { HttpError } from '@/shared/network/http';
import { getDreamOriginalImageSource, getImageConfig } from '@/apps/dreamer/core/dream/images';
import { getTranscriptionLocale } from '@/apps/dreamer/core/lib/locale';
import { buildPaywallHref } from '@/apps/dreamer/features/paywall/route';
import { TID } from '@/shared/platform/testIDs';
import { ChatMessage, DreamAnalysis, type DreamChatCategory } from '@/apps/dreamer/core/types';
import { type ThemeMode } from '@/shared/design/types';
import { incrementLocalExplorationCount } from '@/apps/dreamer/features/quota/providers/GuestAnalysisCounter';
import { markMockExploration } from '@/apps/dreamer/features/quota/providers/MockQuotaEventStore';
import { quotaService } from '@/apps/dreamer/features/quota/service';
import { DreamerArtworkWindow } from '@/shared/ui/DreamerBackground';
import { FlatGlassCard } from '@/apps/dreamer/core/ui/GlassCard';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { DecoLines } from '@/shared/design/journalTheme';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useNetworkState } from 'expo-network';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  findNodeHandle,
  Keyboard,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Pressable as GesturePressable } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, withTiming, type CSSStyle } from 'react-native-reanimated';
import { TypeScale } from '@/shared/design/typeScale';

type CategoryType = DreamChatCategory;
type SendMessageOptions = {
  retryErrorId?: string;
  userText?: string;
  suggestion?: ChatSuggestion;
  category?: Exclude<CategoryType, 'general'>;
  clientRequestId?: string;
  meta?: ChatMessage['meta'];
};

const LEGACY_DRAFT_PREFIXES = ['Here is my dream:'];

const QUICK_CATEGORIES = [
  { id: 'symbols', labelKey: 'dream_chat.quick.symbols', icon: 'sparkles' as const },
  { id: 'emotions', labelKey: 'dream_chat.quick.emotions', icon: 'heart.fill' as const },
  { id: 'growth', labelKey: 'dream_chat.quick.growth', icon: 'leaf.fill' as const },
] as const;

const QUOTA_CHECK_TIMEOUT_MS = 12000; // Fail gracefully if quota check hangs
/** The conversation's reading column on a wide window: about seventy characters a line. */
const READING_COLUMN_WIDTH = 720;
/** On two facing pages, the share of the width the dream's page takes, on the left. */
const DREAM_PAGE_SHARE = 0.36;

// Sent turns and replies are built by the send operation; the screen adds its own notes.
const createChatMessage = (role: 'user' | 'model', text: string, meta?: ChatMessage['meta']): ChatMessage => ({
  id: generateUUID(),
  role,
  text,
  createdAt: Date.now(),
  ...(meta ? { meta } : {}),
});

const resolveChatMessageMeta = (options?: {
  category?: Exclude<CategoryType, 'general'>;
  meta?: ChatMessage['meta'];
}): ChatMessage['meta'] | undefined => {
  const meta = {
    ...(options?.meta ?? {}),
    ...(options?.category ? { category: options.category } : {}),
  };
  return Object.keys(meta).length > 0 ? meta : undefined;
};

const isExploration360SynthesisUpgradeError = (error: unknown): boolean => {
  if (!(error instanceof HttpError)) return false;
  const body = error.body as { code?: unknown; error?: unknown } | undefined;
  return (
    error.status === 402 &&
    (body?.code === 'EXPLORATION_360_SYNTHESIS_PLUS_REQUIRED' ||
      body?.error === 'EXPLORATION_360_SYNTHESIS_PLUS_REQUIRED')
  );
};

// Track chat history migrations across screen mounts to prevent duplicate writes when
// users rapidly open the same chat multiple times.
const CHAT_HISTORY_MIGRATION_VERSION = 1;
const chatHistoryMigrationInFlightByDreamId = new Map<string, Promise<void>>();
const chatHistoryMigrationCompletedByDreamId = new Map<string, number>();

function normalizeChatHistory(dream: DreamAnalysis, dreamIdentity: string, t: ReturnType<typeof useTranslation>['t']) {
  type LegacyChatMessage = Partial<Omit<ChatMessage, 'id'>> & {
    id?: unknown;
    createdAt?: unknown;
  };

  if (dream.chatHistory && dream.chatHistory.length > 0) {
    const localizedPrefix = t('dream_chat.draft_prefix');
    let didChange = false;
    const normalized = dream.chatHistory.map((msg, index) => {
      const legacyMsg: LegacyChatMessage = msg;

      const rawId = legacyMsg.id;
      const fallbackId = `legacy-${dreamIdentity}-${index}`;
      const nextId = typeof rawId === 'string' && rawId.length > 0 ? rawId : fallbackId;
      if (nextId !== rawId) {
        didChange = true;
      }

      const rawCreatedAt = legacyMsg.createdAt;
      const createdAt =
        typeof rawCreatedAt === 'number' && Number.isFinite(rawCreatedAt) ? rawCreatedAt : undefined;
      if (createdAt !== rawCreatedAt && rawCreatedAt !== undefined) {
        didChange = true;
      }

      const next: ChatMessage = { ...msg, id: nextId, createdAt };

      if (index !== 0 || next.role !== 'user') return next;

      const text = next.text ?? '';
      for (const legacyPrefix of LEGACY_DRAFT_PREFIXES) {
        if (text.startsWith(legacyPrefix)) {
          const rest = text.slice(legacyPrefix.length).trimStart();
          const updatedText = rest ? `${localizedPrefix} ${rest}` : localizedPrefix;
          if (updatedText !== text) {
            didChange = true;
          }
          return { ...next, text: updatedText };
        }
      }
      return next;
    });

    return { messages: normalized, didChange };
  }
  return { messages: [] as ChatMessage[], didChange: false };
}

function initialChatMessages(dream: DreamAnalysis | undefined, dreamIdentity: string, t: ReturnType<typeof useTranslation>['t']): ChatMessage[] {
  if (!dream) return [];
  const restored = normalizeChatHistory(dream, dreamIdentity, t).messages;
  return restored.length ? restored : [createChatMessage('model', t('dream_chat.initial_greeting', { title: dream.title }))];
}

export function DreamChatScreen() {
  const route = useLocalSearchParams<{ id: string; remoteId?: string; clientRequestId?: string }>();
  const { user } = useAuth();
  return <DreamChatContent key={JSON.stringify([user?.id, route.id, route.remoteId, route.clientRequestId])} />;
}

function DreamChatContent() {
  const isFocused = useIsFocused();
  const { t } = useTranslation();
  const { id, remoteId, clientRequestId, category, mode: routeMode, messageId: routeMessageId } = useLocalSearchParams<{
    id: string;
    remoteId?: string;
    clientRequestId?: string;
    category?: string;
    mode?: string;
    messageId?: string | string[];
  }>();
  const targetMessageId = Array.isArray(routeMessageId) ? routeMessageId[0] : routeMessageId;
  const { dreams } = useDreamsData();
  const { updateDream } = useDreamsActions();
  const { colors, mode, shadows } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { user } = useAuth();
  const { language } = useLanguage();
  const isMockMode = isMockModeEnabled();
  const debugChat = __DEV__ && isChatDebugEnabled();
  const dreamId = useMemo(() => Number(id), [id]);
  const dream = useMemo(() => resolveDreamRoute(dreams, { id, remoteId, clientRequestId }), [dreams, id, remoteId, clientRequestId]);
  const dreamIdentity = dream ? `${user?.id ?? 'guest'}:${getDreamIdentityKey(dream)}` : '';
  // The request id outlives the first sync, when the dream gets its server id.
  const draftKey = dream ? `${user?.id ?? 'guest'}:${dream.clientRequestId ? `client:${dream.clientRequestId}` : getDreamIdentityKey(dream)}` : '';
  const exploration360Status = useMemo(() => getExploration360SynthesisStatus(dream), [dream]);
  const { quotaStatus, canExplore, canChat, tier } = useQuota({ dreamId, dream });
  const networkState = useNetworkState();
  const hasNetwork = useMemo(() => {
    if (networkState.isInternetReachable != null) {
      return networkState.isInternetReachable;
    }
    if (networkState.isConnected != null) {
      return networkState.isConnected;
    }
    return true;
  }, [networkState.isConnected, networkState.isInternetReachable]);

  const composerRef = useRef<ChatComposerHandle>(null);
  const { isSending: isLoading, send: sendChat } = useDreamChatSend();
  const {
    activeCategory: activeSendCategory,
    isLocked: isSendStarting,
    tryAcquire: tryAcquireSendLock,
    release: releaseSendLock,
  } = useChatSendLock();
  const isInteractionLocked = isLoading || isSendStarting;
  // A dismissed request may already have committed. Accept that exact turn
  // when its history loads, without replacing an active stream or a newer draft.
  const history = dream?.chatHistory;
  const confirmed = isInteractionLocked ? undefined : confirmedChatDraft(draftKey, history);
  const [messages, setMessages] = useState<ChatMessage[]>(() => initialChatMessages(dream, dreamIdentity, t));
  const [messageScope, setMessageScope] = useState({ dreamIdentity, t, history });
  if (messageScope.dreamIdentity !== dreamIdentity || messageScope.t !== t || (confirmed && messageScope.history !== history)) {
    setMessageScope({ dreamIdentity, t, history });
    setMessages(() => initialChatMessages(dream, dreamIdentity, t));
  }
  useEffect(() => {
    if (!confirmed) return;
    if (composerRef.current) composerRef.current.clearSentText(confirmed.text.trim(), confirmed.clientRequestId);
    else setUnsentDraft(draftKey, '');
  }, [confirmed, draftKey]);

  // Partial model reply for the active send. Identity is the user message request id.
  const streamingRequestIdRef = useRef<string | null>(null);
  // The list shows the partial reply as a virtual trailing model message, read from this
  // channel: a fragment renders the list, not this screen (its header, composer and sheets).
  // The screen keeps only whether text has arrived, to drop the "thinking" indicator.
  const [streamingReply] = useState(createStreamingReplyChannel);
  const [hasStreamingText, setHasStreamingText] = useState(false);
  const showThinkingIndicator = isInteractionLocked && !hasStreamingText;
  // Read only by the composer: a drag in the conversation does not render this screen again.
  const [scrollActivity] = useState(createScrollActivity);
  const [explorationBlocked, setExplorationBlocked] = useState(false);
  const [quotaCheckComplete, setQuotaCheckComplete] = useState(!dream);
  const [quotaCheckError, setQuotaCheckError] = useState<string | null>(null);
  const [quotaInputs, setQuotaInputs] = useState({ dream, canExplore, t });
  if (quotaInputs.dream !== dream || quotaInputs.canExplore !== canExplore || quotaInputs.t !== t) {
    setQuotaInputs({ dream, canExplore, t });
    setQuotaCheckComplete(!dream);
    setQuotaCheckError(null);
  }
  const quotaRequestRef = useRef(0);
  const quotaCheckTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (quotaCheckTimeoutRef.current) {
        clearTimeout(quotaCheckTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!debugChat) return;
    console.debug('[DreamChat] mount', {
      dreamId,
      routeId: id,
      hasUser: Boolean(user),
      ts: Date.now(),
    });
    return () => {
      console.debug('[DreamChat] unmount', { dreamId, ts: Date.now() });
    };
  }, [debugChat, dreamId, id, user]);

  useEffect(() => {
    if (!debugChat) return;
    console.debug('[DreamChat] state', {
      dreamId,
      messageCount: messages.length,
      isLoading,
      ts: Date.now(),
    });
  }, [debugChat, dreamId, isLoading, messages.length]);

  // Speech recognition locale based on language
  const transcriptionLocale = useMemo(() => getTranscriptionLocale(language), [language]);

  const quotaMessages = quotaStatus?.usage.messages;
  const rawMessageLimit = quotaMessages?.limit;
  const fallbackMessageLimit =
    QUOTAS[tier === 'plus' ? 'plus' : tier === 'free' ? 'free' : 'guest'].messagesPerDream;
  const messageLimit = typeof rawMessageLimit === 'number'
    ? rawMessageLimit
    : rawMessageLimit === null
      ? null
      : fallbackMessageLimit;

  const quotaRemaining = typeof quotaMessages?.remaining === 'number' ? quotaMessages.remaining : null;
  const { used: userMessageCount, remaining: messagesRemaining } = useMemo(
    () => chatTurnAllowance(messages, messageLimit, quotaRemaining),
    [messageLimit, messages, quotaRemaining],
  );
  const messageLimitReached = messageLimit !== null && messagesRemaining <= 0;
  const messageCounterLabel = typeof messageLimit === 'number'
    ? t('dream_chat.message_counter', { used: userMessageCount, limit: messageLimit })
    : '';
  // A free account's ceiling is the end of its included exchanges, not a safety stop.
  const freeLimitCopy = useMemo(() => ({
    free: messageLimit ?? QUOTAS.free.messagesPerDream ?? 0,
  }), [messageLimit]);

  const isExistingExploration = useMemo(() => {
    if (!dream) return false;
    return getDreamAnalysisState(dream).isExplored;
  }, [dream]);
  const shouldGateOnQuotaCheck = !isExistingExploration;
  const hasQuotaCheckClearance = shouldGateOnQuotaCheck ? quotaCheckComplete : true;
  const isQuotaGateBlocked = shouldGateOnQuotaCheck && explorationBlocked;

  // Guests need an account first; free accounts go straight to the Plus offer.
  const openMessageLimitUpgrade = useCallback(() => {
    router.push(tier === 'guest'
      ? '/settings?section=account&auth=signup'
      : buildPaywallHref('chat_limit'));
  }, [tier]);

  const showMessageLimitAlert = useCallback(() => {
    const actions = [
      { text: t('common.ok') },
      ...(tier === 'plus'
        ? []
        : [{
          text: tier === 'guest'
            ? t('dream_chat.limit_cta_guest')
            : t('dream_chat.limit_cta_free'),
          onPress: openMessageLimitUpgrade,
        }]),
    ];
    Alert.alert(
      tier === 'plus' ? t('dream_chat.message_limit.title') : t('dream_chat.limit_free.title', freeLimitCopy),
      tier === 'plus' ? t('dream_chat.limit_warning')
        : t(tier === 'guest' ? 'dream_chat.limit_guest.body' : 'dream_chat.limit_free.body', freeLimitCopy),
      actions
    );
  }, [freeLimitCopy, openMessageLimitUpgrade, t, tier]);

  const checkQuota = useCallback(() => {
    if (!isMountedRef.current || !dream) return;
    const request = ++quotaRequestRef.current;
    const isCurrent = () => isMountedRef.current && quotaRequestRef.current === request;
    if (quotaCheckTimeoutRef.current) clearTimeout(quotaCheckTimeoutRef.current);
    let didTimeout = false;
    let timeout: ReturnType<typeof setTimeout>;
    const timeoutPromise = new Promise<boolean>((_, reject) => {
      timeout = setTimeout(() => {
        didTimeout = true;
        reject(new Error('QUOTA_CHECK_TIMEOUT'));
      }, QUOTA_CHECK_TIMEOUT_MS);
      quotaCheckTimeoutRef.current = timeout;
    });
    return Promise.race([canExplore(), timeoutPromise]).then(canExploreDream => {
      if (isCurrent()) setExplorationBlocked(!canExploreDream);
    }).catch(error => {
      if (!isCurrent()) return;
      if (__DEV__ && !didTimeout) console.error('[DreamChat] Quota check failed:', error);
      setQuotaCheckError(t('dream_chat.quota_check_error'));
    }).finally(() => {
      clearTimeout(timeout);
      if (quotaCheckTimeoutRef.current === timeout) quotaCheckTimeoutRef.current = null;
      if (isCurrent()) setQuotaCheckComplete(true);
    });
  }, [dream, canExplore, t]);

  const runQuotaCheck = useCallback(() => {
    setQuotaCheckComplete(!dream);
    setQuotaCheckError(null);
    return checkQuota();
  }, [checkQuota, dream]);

  useEffect(() => {
    void checkQuota();
    return () => {
      quotaRequestRef.current += 1;
      if (quotaCheckTimeoutRef.current) clearTimeout(quotaCheckTimeoutRef.current);
    };
  }, [checkQuota]);

  // Persist a legacy history migration once per entry/language. Local messages
  // reset only with their identity, so storage updates cannot overwrite a stream.
  const migrateChatHistory = useEffectEvent(() => {
    if (!dream) return;

    const { messages: normalized, didChange } = normalizeChatHistory(dream, dreamIdentity, t);
    if (
      didChange &&
      chatHistoryMigrationCompletedByDreamId.get(dreamIdentity) !== CHAT_HISTORY_MIGRATION_VERSION &&
      !chatHistoryMigrationInFlightByDreamId.has(dreamIdentity)
    ) {
      const migration = attempt(async () => {
        await updateDream({ ...dream, chatHistory: normalized } as DreamAnalysis);
        chatHistoryMigrationCompletedByDreamId.set(dreamIdentity, CHAT_HISTORY_MIGRATION_VERSION);
      }, {
        catch: (error) => {
          if (__DEV__) {
            console.warn('[DreamChat] Failed to persist chat history migration', error);
          }
        },
        finally: () => { chatHistoryMigrationInFlightByDreamId.delete(dreamIdentity); },
      });
      chatHistoryMigrationInFlightByDreamId.set(dreamIdentity, migration);
    }
  });
  useEffect(() => { migrateChatHistory(); }, [dreamIdentity, t]);

  const sendMessage = useCallback(
    async (
      messageText: string,
      displayText?: string,
      options?: SendMessageOptions
    ) => {
      const textToSend = messageText;
      if (!textToSend || !dream) return;
      const resolvedDisplayText = displayText ?? textToSend;
      const messageMeta = resolveChatMessageMeta({
        category: options?.category,
        meta: options?.meta,
      });
      const chatRequestId = options?.clientRequestId ?? generateUUID();

      // Take the lock before the first await: two taps must not queue two consent continuations.
      if (isLoading || !tryAcquireSendLock(options?.category ?? 'general')) {
        return;
      }

      await attempt(async () => {
      if (messageMeta?.exploration360Synthesis && !canUseExploration360Synthesis(tier)) {
        router.push(buildPaywallHref('exploration_limit'));
        return;
      }
      if (!(await requestAiConsent(t)) || !isMountedRef.current) return;
      const { baseMessages, used, remaining } = chatTurnAllowance(messages, messageLimit, quotaRemaining,
        options?.retryErrorId || options?.clientRequestId
          ? { clientRequestId: options.clientRequestId, errorId: options.retryErrorId }
          : undefined);
      if (debugChat) {
        console.debug('[DreamChat] sendMessage start', {
          dreamId: dream.id,
          baseMessageCount: baseMessages.length,
          textLength: textToSend.length,
          ts: Date.now(),
        });
      }

      if (remaining <= 0) {
        // Only show alert for new explorations; existing explorations have the banner
        if (!isExistingExploration) {
          showMessageLimitAlert();
        }
        return;
      }

      if (!hasNetwork && !isMockMode) {
        Alert.alert(
          t('common.error_title'),
          t('error.network'),
          [{ text: t('common.ok') }]
        );
        return;
      }

      // Safety: block sending while the initial exploration quota check is still running
      if (shouldGateOnQuotaCheck && !hasQuotaCheckClearance) {
        return;
      }

      // Check exploration quota for first message (new exploration)
      const isFirstUserMessage = used === 0;

      if (isFirstUserMessage && !isExistingExploration) {
        // Block if exploration is already blocked
        if (explorationBlocked) {
          return;
        }
        // Clear cached quota counts before checking to avoid stale cache windows
        quotaService.invalidate(user);
        // Double-check exploration quota before starting new exploration
        try {
          const canExploreDream = await canExplore();
          if (!canExploreDream) {
            setExplorationBlocked(true);
            return;
          }
          // Note: Actual quota enforcement happens server-side via DB trigger
          // when the AI response is added to chat_history. This client-side check
          // provides fast feedback to the user.
        } catch (error) {
          if (error instanceof QuotaError && error.code === QuotaErrorCode.EXPLORATION_LIMIT_REACHED) {
            setExplorationBlocked(true);
            return;
          }
          if (__DEV__) {
            console.error('[DreamChat] Exploration quota check failed:', error);
          }
          Alert.alert(
            t('common.error_title'),
            t('dream_chat.quota_check_error'),
            [{ text: t('common.ok') }]
          );
          return;
        }
      }

      // Check message quota before sending
      const canSendMessage = await canChat();
      if (!isMountedRef.current) return;
      if (!canSendMessage) {
        showMessageLimitAlert();
        return;
      }

      const onStreamDelta = (text: string) => {
        if (streamingRequestIdRef.current !== chatRequestId) return;
        streamingReply.publish({ requestId: chatRequestId, text });
        setHasStreamingText(Boolean(text));
      };
      // `replyId`: the completed reply that takes the streaming bubble's place.
      const finishStreaming = (replyId?: string) => {
        if (streamingRequestIdRef.current !== chatRequestId) return;
        streamingRequestIdRef.current = null;
        streamingReply.end(replyId);
        setHasStreamingText(false);
      };
      // A dream still being synced shows its turn only with the reply.
      let syncing = false;
      let updatedMessages = baseMessages;
      await attempt(async () => {
        const result = await sendChat({
          dream, userId: user?.id, mock: isMockMode, text: textToSend,
          displayText: resolvedDisplayText, language, requestId: chatRequestId,
          meta: messageMeta, baseMessages,
          onAccepted: pendingMessages => {
            if (!options?.retryErrorId) composerRef.current?.markSubmitting(textToSend, chatRequestId);
            if (pendingMessages) {
              updatedMessages = pendingMessages;
              setMessages(pendingMessages);
            }
            streamingRequestIdRef.current = chatRequestId;
          },
          onReply: (finalMessages, replyId) => {
            // Until the reply, leaving this screen can still cancel the request. A retry
            // owns the turn in history, never a new draft the writer has started since.
            composerRef.current?.clearSentText(textToSend, chatRequestId);
            setMessages(finalMessages);
            finishStreaming(replyId);
          },
          onDelta: onStreamDelta,
        });
        if (result.status === 'cancelled' || result.status === 'ignored') return;
        if (result.status === 'failed') {
          updatedMessages = result.pendingMessages;
          syncing = result.syncing;
          throw result.error;
        }
        if (debugChat) {
          console.debug('[DreamChat] sendMessage success', {
            dreamId: result.dream.id, finalMessageCount: result.messages.length, ts: Date.now(),
          });
        }
        if (isFirstUserMessage) {
          if (isMockMode) await markMockExploration({ id: dreamId });
          if (!user && !isExistingExploration) {
            incrementLocalExplorationCount().catch((err) => {
              if (__DEV__) console.warn('[DreamChat] Failed to increment exploration count', err);
            });
          }
        }
        quotaService.invalidate(user);
        if (result.synced && isMountedRef.current) router.setParams(getDreamRouteParams(result.dream));
      }, {
        catch: (error) => {
          if (!isMountedRef.current) return;
          if (error instanceof AiConsentWithdrawnError) {
            if (!syncing) setMessages(baseMessages);
            restoreUnsentChatText(composerRef.current, options?.userText, options?.suggestion);
            return;
          }
          if (messageMeta?.exploration360Synthesis && isExploration360SynthesisUpgradeError(error)) {
            if (!syncing) setMessages(baseMessages);
            restoreUnsentChatText(composerRef.current, options?.userText, options?.suggestion);
            router.push(buildPaywallHref('exploration_limit'));
            return;
          }
          if (syncing) {
            if (__DEV__) console.error('[DreamChat] Sync error:', error);
            Alert.alert(t('dream_chat.sync_failed_title'), t('dream_chat.sync_failed_message'), [{ text: t('common.ok') }]);
            return;
          }
          if (__DEV__) console.error('Chat error:', error);
          const classified = error instanceof Error ? classifyError(error, t) : null;
          const errorText = classified?.userMessage ?? t('dream_chat.error_message');
          if (coerceQuotaError(error, tier)?.code === QuotaErrorCode.EXPLORATION_LIMIT_REACHED) {
            setExplorationBlocked(true);
            quotaService.invalidate(user);
          }
          const errorMessage = createChatMessage('model', errorText, {
            isError: true,
            retry: classified?.canRetry === false ? undefined : {
              messageText: textToSend, displayText: resolvedDisplayText,
              userText: options?.userText, clientRequestId: chatRequestId,
            },
          });
          setMessages([...updatedMessages, errorMessage]);
        },
        finally: () => { finishStreaming(); },
      });
      }, { finally: releaseSendLock });
    },
    [
      debugChat,
      canChat,
      canExplore,
      dream,
      dreamId,
      explorationBlocked,
      hasNetwork,
      hasQuotaCheckClearance,
      isLoading,
      isExistingExploration,
      isMockMode,
      language,
      messageLimit,
      messages,
      quotaRemaining,
      releaseSendLock,
      showMessageLimitAlert,
      shouldGateOnQuotaCheck,
      streamingReply,
      t,
      tier,
      tryAcquireSendLock,
      sendChat,
      user,
    ]
  );

  const [quickTopicsOpen, setQuickTopicsOpen] = useState<boolean | null>(null);
  const collapseForWriting = useCallback((active: boolean) => {
    if (active) setQuickTopicsOpen(false);
  }, []);
  const routeSuggestion = chatSuggestion(category, routeMode, dream?.reflectionQuestions, t);
  const canInteract = hasQuotaCheckClearance && !isQuotaGateBlocked
    && !isInteractionLocked && !(shouldGateOnQuotaCheck && quotaCheckError);
  const allowSuggestions = canInteract && !messageLimitReached;
  const synthesisRequiresPlus = !canUseExploration360Synthesis(tier);
  // The Plus offer is still available after the last exchange. Drafting a recap requires room to send it.
  const allowSynthesisAction = synthesisRequiresPlus ? canInteract : allowSuggestions;
  useChatCategoryPrompt({
    scopeKey: draftKey,
    promptKey: routeSuggestion ? JSON.stringify([category, routeMode]) : null,
    enabled: isFocused && allowSuggestions && !!dream && !targetMessageId
      && (!routeSuggestion?.synthesis || (exploration360Status.canGenerateSynthesis && !synthesisRequiresPlus)),
    onPrepare: () => {
      if (!routeSuggestion || !composerRef.current) return;
      setQuickTopicsOpen(false);
      composerRef.current.prepare(routeSuggestion);
      router.setParams({ category: undefined, mode: undefined });
    },
  });
  const showTopics = quickTopicsOpen ?? (!routeSuggestion && userMessageCount === 0);

  const handleRetryMessage = useCallback(
    (message: ChatMessage) => {
      // No lock check here: `sendMessage` takes the send lock itself, and a check on this
      // render's state would refuse a tap made after the lock is already released.
      const retry = message.meta?.retry;
      if (!retry) return;
      // The question and its error stay on screen until the send is accepted, which puts
      // the same question back in place: the list never drops a message it shows again.
      const metadata = messages.find(msg => msg.id === retry.clientRequestId && msg.role === 'user')?.meta;
      sendMessage(retry.messageText, retry.displayText, {
        retryErrorId: message.id,
        clientRequestId: retry.clientRequestId,
        userText: retry.userText,
        category: metadata?.category === 'general' ? undefined : metadata?.category,
        meta: metadata?.exploration360Synthesis ? { exploration360Synthesis: true } : undefined,
      });
    },
    [messages, sendMessage]
  );
  const targetFailedMessage = useMemo(() => {
    if (!targetMessageId) return null;
    return messages.find((message) => message.id === targetMessageId) ?? null;
  }, [messages, targetMessageId]);
  const targetRetryRef = useRef<ViewInstance>(null);

  useEffect(() => {
    if (!targetFailedMessage) return undefined;
    const handle = scheduleIdleTask(() => {
      const node = findNodeHandle(targetRetryRef.current);
      if (node) {
        AccessibilityInfo.setAccessibilityFocus(node);
      }
    });
    return () => handle.cancel();
  }, [targetFailedMessage]);

  const handleSynthesisPress = () => {
    if (!allowSynthesisAction || !exploration360Status.canGenerateSynthesis) return;
    if (synthesisRequiresPlus) {
      router.push(buildPaywallHref('exploration_limit'));
      return;
    }
    composerRef.current?.prepare({ text: t('dream_chat.prompt.synthesis_360'), synthesis: true });
  };

  const handleQuickCategory = (categoryId: string) => {
    if (!allowSuggestions) return;
    const suggestion = chatSuggestion(categoryId, undefined, undefined, t);
    if (suggestion) composerRef.current?.prepare(suggestion);
    setQuickTopicsOpen(false);
  };

  const gradientColors = noctalia.screen.gradient;

  const imageGradientColors = ([
    'transparent',
    `${noctalia.screen.background}E6`,
    noctalia.screen.background,
  ] as const);
  const backButtonSurface = {
    backgroundColor: noctalia.surface.raised,
    borderWidth: 1,
    borderColor: noctalia.surface.border,
  };
  const getQuickCategoryColor = (categoryId: string) => {
    if (categoryId === 'emotions') return colors.tags.mystical;
    if (categoryId === 'growth') return colors.tags.calm;
    return noctalia.accent.base;
  };

  const media = useDreamMedia(dream);
  const { width: windowWidth, height: windowHeight } = useContentWindow();
  const safeTop = useSafeAreaInsets().top;
  // A tablet or the open Duo on its side: the dream on the left page, the conversation on the right.
  const spreadOpen = getWindowClass(windowWidth, windowHeight) === 'expanded';
  const conversationWidth = spreadOpen ? windowWidth * (1 - DREAM_PAGE_SHARE) : windowWidth;
  // Two facing pages are read at arm's length even when the conversation's page is narrow (the open Duo).
  const readingWidth = spreadOpen || conversationWidth >= TABLET_BREAKPOINT
    ? Math.min(READING_COLUMN_WIDTH, conversationWidth - 48)
    : undefined;
  const [paintingHeight, setPaintingHeight] = useState(0);
  const lastMessage = messages[messages.length - 1];
  const replyChoices = useMemo(() => (lastMessage?.role === 'model' && !lastMessage.meta?.isError
    ? extractReplyChoices(lastMessage.text)
    : []), [lastMessage]);
  // The dream's page and journal card keep the same painting: the conversation reads it there.
  const dreamImage = getDreamOriginalImageSource(dream, media);
  // Use full-resolution image config for chat view
  const imageConfig = getImageConfig('full', dreamImage?.uri);

  const handleBackPress = useCallback(() => {
    // An open keyboard would otherwise take the first tap on the way out.
    Keyboard.dismiss();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/journal');
    }
  }, []);

  if (!dream) {
    return (
      <LinearGradient colors={gradientColors} style={styles.container}>
        <DreamerArtworkWindow scene="dialogue" />
        <Text style={[styles.errorText, { color: noctalia.text.primary }]}>{t('dream_chat.not_found.title')}</Text>
        {!user ? (
          <SignInToOpenDream destination={dreamAuthReturnDestination('dream-chat', { id, remoteId, clientRequestId, category, mode: routeMode, messageId: routeMessageId })} />
        ) : null}
        <PressableScale
          onPress={handleBackPress}
          style={[styles.missingDreamBackButton, { backgroundColor: noctalia.action.primary }]}
        >
          <Text style={[styles.missingDreamBackButtonText, { color: noctalia.action.primaryText }]}>{t('dream_chat.not_found.back')}</Text>
        </PressableScale>
      </LinearGradient>
    );
  }

  // If exploration is blocked, show upgrade screen
  if (isQuotaGateBlocked) {
    return (
      <LinearGradient colors={gradientColors} style={styles.container}>
        <DreamerArtworkWindow scene="dialogue" />
        <PressableScale
          onPress={handleBackPress}
          style={[styles.floatingBackButton, shadows.lg, backButtonSurface]}
          accessibilityRole="button"
          accessibilityLabel={t('journal.back_button')}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <IconSymbol name="chevron.left" size={22} color={noctalia.accent.text} />
        </PressableScale>

        <View style={[styles.blockedContainer]} testID={TID.Chat.ScreenBlocked}>
          <IconSymbol name="lock.fill" size={64} color={noctalia.accent.text} />
          <Text style={[styles.blockedTitle, { color: noctalia.text.primary }]}>
            {t('dream_chat.exploration_limit.title')}
          </Text>
          <Text style={[styles.blockedMessage, { color: noctalia.text.secondary }]}>
            {tier === 'guest'
              ? t('dream_chat.exploration_limit.message_guest')
              : t('dream_chat.exploration_limit.message_free')}
          </Text>
          <PressableScale
            accessibilityRole="button"
            style={[styles.upgradeButton, shadows.lg, { backgroundColor: noctalia.action.primary }]}
            onPress={() => router.push(tier === 'guest'
              ? '/settings?section=account&auth=signup'
              : buildPaywallHref('exploration_limit'))}
          >
            <IconSymbol name="arrow.up.circle" size={24} color={noctalia.action.primaryText} />
            <Text style={[styles.upgradeButtonText, { color: noctalia.action.primaryText }]}>
              {tier === 'guest' ? t('dream_chat.exploration_limit.cta_guest') : t('dream_chat.exploration_limit.cta_free')}
            </Text>
          </PressableScale>
        </View>
      </LinearGradient>
    );
  }

  // Show loading or error while checking quota
  if (shouldGateOnQuotaCheck && (!quotaCheckComplete || quotaCheckError)) {
    return (
      <LinearGradient colors={gradientColors} style={styles.container}>
        <DreamerArtworkWindow scene="dialogue" />
        <PressableScale
          onPress={handleBackPress}
          style={[styles.floatingBackButton, shadows.lg, backButtonSurface]}
          accessibilityRole="button"
          accessibilityLabel={t('journal.back_button')}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <IconSymbol name="chevron.left" size={22} color={noctalia.accent.text} />
        </PressableScale>

        <View style={styles.quotaCheckContainer}>
          {quotaCheckError ? (
            <>
              <IconSymbol name="exclamationmark.triangle.fill" size={48} color={noctalia.status.danger.icon} />
              <Text style={[styles.errorText, { color: noctalia.text.primary, marginTop: 16 }]}>
                {quotaCheckError}
              </Text>
              <PressableScale
                style={[styles.retryButton, { backgroundColor: noctalia.action.primary }]}
                onPress={runQuotaCheck}
              >
                <Text style={[styles.retryButtonText, { color: noctalia.action.primaryText }]}>
                  {t('analysis.retry')}
                </Text>
              </PressableScale>
            </>
          ) : (
            <>
              <ActivityIndicator size="large" color={noctalia.accent.text} />
              <Text style={[styles.errorText, { color: noctalia.text.secondary, marginTop: 16 }]}>
                {t('dream_chat.checking_access')}
              </Text>
            </>
          )}
        </View>
      </LinearGradient>
    );
  }

  const headerComponent = (
    <>
      {/* Without its own image the dream shows the bundled painting, which sets its own
          height (short in a short window, like a phone or an open Duo on its side); the
          title then sits just under it instead of at the bottom of a fixed frame. */}
      {spreadOpen ? <View style={styles.spreadHeadSpace} /> : (
      <View style={dream?.imageUrl ? styles.imageContainer : styles.artworkContainer}
        onLayout={(event) => {
          const next = Math.round(event.nativeEvent.layout.height);
          setPaintingHeight((previous) => previous === next ? previous : next);
        }}>
        {dream?.imageUrl ? (
          <Image
            source={dreamImage}
            style={styles.dreamImage}
            contentFit={imageConfig.contentFit}
            transition={imageConfig.transition}
            cachePolicy={imageConfig.cachePolicy}
            priority={imageConfig.priority}
            placeholder={{ blurhash: 'L6PZfSi_.AyE_3t7t7R**0o#DgR4' }}
          />
        ) : (
          <DreamerArtworkWindow scene="dialogue" />
        )}
        <LinearGradient
          colors={imageGradientColors}
          style={styles.imageGradient}
        >
          <Text style={[styles.dreamTitle, { color: noctalia.text.primary }]} numberOfLines={2}>
            {dream.title}
          </Text>
          {dream.shareableQuote ? (
            <Text style={[styles.dreamQuotePreview, { color: noctalia.text.secondary }]}>
              {t('common.quoted', { text: dream.shareableQuote })}
            </Text>
          ) : null}
        </LinearGradient>
      </View>
      )}
      <View style={readingWidth ? { width: '100%', maxWidth: readingWidth, alignSelf: 'center' } : undefined}>
      {/* Decorative rule between header and content */}
      <View style={styles.decoRuleContainer}>
        <View style={[DecoLines.rule, { backgroundColor: noctalia.accent.base }]} />
      </View>
      <Exploration360Panel
        canGenerateSynthesis={exploration360Status.canGenerateSynthesis}
        hasSynthesis={exploration360Status.hasSynthesis}
        onSynthesisPress={handleSynthesisPress}
        synthesisDisabled={!allowSynthesisAction}
        requiresPlus={synthesisRequiresPlus}
        style={styles.exploration360Panel}
      />
      {targetFailedMessage ? (
        <View
          ref={targetRetryRef}
          testID={TID.Chat.RetryTarget}
          accessible
          accessibilityRole="summary"
          accessibilityLiveRegion="polite"
          accessibilityLabel={t('dream_chat.retry_target.label')}
          style={[
            styles.retryTargetCard,
            {
              backgroundColor: noctalia.status.warning.background,
              borderColor: noctalia.status.warning.border,
            },
          ]}
        >
          <Text style={[styles.retryTargetTitle, { color: noctalia.status.warning.text }]}>
            {t('dream_chat.retry_target.label')}
          </Text>
          <Text style={[styles.retryTargetBody, { color: noctalia.text.secondary }]} numberOfLines={3}>
            {targetFailedMessage.text}
          </Text>
          {targetFailedMessage.meta?.retry ? (
            <PressableScale
              onPress={() => handleRetryMessage(targetFailedMessage)}
              disabled={isInteractionLocked}
              accessibilityRole="button"
              accessibilityLabel={t('dream_chat.retry_target.cta')}
              style={[
                styles.retryTargetButton,
                { backgroundColor: noctalia.action.primary, opacity: isInteractionLocked ? 0.75 : 1 },
              ]}
            >
              <Text style={[styles.retryTargetButtonText, { color: noctalia.action.primaryText }]}>
                {t('dream_chat.retry_target.cta')}
              </Text>
            </PressableScale>
          ) : null}
        </View>
      ) : null}
      {!messageLimitReached && (
        <View style={styles.quickCategoriesContainer}>
          <PressableScale
            testID="btn.chat.quickTopics"
            accessibilityRole="button"
            accessibilityState={{ expanded: showTopics }}
            onPress={() => setQuickTopicsOpen(!showTopics)}
            style={styles.quickTopicsToggle}
          >
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.quickCategoriesLabel, { color: noctalia.text.secondary }]}
            >
              {activeSendCategory && activeSendCategory !== 'general'
                ? t('dream_chat.quick_topics_loading')
                : t('dream_chat.quick_topics')}
            </Text>
            <IconSymbol name={showTopics ? 'chevron.up' : 'chevron.down'} size={16} color={noctalia.text.secondary} />
          </PressableScale>
          {showTopics && <View style={styles.quickCategories}>
            {QUICK_CATEGORIES.map((cat, index) => {
              const catColor = getQuickCategoryColor(cat.id);
              const isActiveQuickCategory = activeSendCategory === cat.id;
              const isQuickDisabled = !allowSuggestions;
              return (
                <Reveal key={cat.id} index={index}>
                  {/* The dim lives on an inner view: Reveal's keyframes hold the outer opacity. */}
                  <Animated.View
                    style={{
                      opacity: isQuickDisabled && !isActiveQuickCategory ? 0.5 : 1,
                      transitionProperty: 'opacity',
                      transitionDuration: DURATION.fast,
                      transitionTimingFunction: EASE.out,
                    } as CSSStyle<ViewStyle>}
                  >
                    <FlatGlassCard
                      onPress={isQuickDisabled ? undefined : () => handleQuickCategory(cat.id)}
                      style={styles.quickCategoryGlass}
                      testID={`quick-category-${cat.id}`}
                      animateOnMount={false}
                      accessibilityRole="button"
                      accessibilityLabel={t(cat.labelKey)}
                    >
                      <View style={[styles.quickCategoryAccent, { backgroundColor: catColor }]} />
                      <View style={styles.quickCategoryInner}>
                        {isActiveQuickCategory ? (
                          <ActivityIndicator size="small" color={noctalia.text.primary} />
                        ) : (
                          <IconSymbol name={cat.icon} size={16} color={noctalia.text.primary} />
                        )}
                        <Text style={[styles.quickCategoryText, { color: noctalia.text.primary }]}>
                          {t(cat.labelKey)}
                        </Text>
                      </View>
                    </FlatGlassCard>
                  </Animated.View>
                </Reveal>
              );
            })}
          </View>}
        </View>
      )}
      </View>
    </>
  );

  // At the limit the card under the input explains it; the disabled input stays blank.
  const composerPlaceholder = messageLimitReached ? '' : t('dream_chat.input.placeholder');

  const shouldShowCounter = typeof messageLimit === 'number';

  // IMPORTANT: Always render these components to prevent Android NullPointerException
  // when animated views are removed mid-animation. Use visible prop instead.
  const composerFooter = (
    <ComposerFooter
      colors={colors}
      mode={mode}
      messageCounterLabel={messageCounterLabel}
      messageLimitReached={messageLimitReached}
      messagesRemaining={messagesRemaining}
      freeLimitCopy={freeLimitCopy}
      t={t}
      tier={tier}
      onUpgrade={openMessageLimitUpgrade}
      visible={shouldShowCounter}
    />
  );

  const composerHeader = (
    <LoadingIndicator text={t('dream_chat.thinking')} visible={showThinkingIndicator} focused={isFocused} />
  );

  // The conversation: the messages in their reading column, the reply's choices, then the composer.
  // At the limit the card under the field takes its place: nothing to type that could not be sent.
  const conversation = (
    <>
      <MessagesList
        messages={messages}
        streamingReply={streamingReply}
        isLoading={showThinkingIndicator}
        loadingText={t('dream_chat.thinking')}
        ListHeaderComponent={headerComponent}
        ListFooterComponent={replyChoices.length > 0 && !messageLimitReached && !isInteractionLocked ? (
          <ReplyChoices
            choices={replyChoices}
            maxWidth={readingWidth}
            disabled={!allowSuggestions}
            onChoose={(choice) => composerRef.current?.prepare({ text: choice })}
          />
        ) : undefined}
        readingWidth={readingWidth}
        style={[styles.messagesContainer, { backgroundColor: noctalia.screen.background }]}
        contentContainerStyle={styles.messagesContent}
        onRetryMessage={handleRetryMessage}
        retryA11yLabel={t('analysis.retry')}
        onScrollStateChange={scrollActivity.set}
      />

      <ChatComposer
        ref={composerRef}
        draftKey={draftKey}
        onPersonalDraftChange={collapseForWriting}
        retryRequestId={lastMessage?.meta?.retry?.clientRequestId}
        onSendText={(text, suggestion, requestId) => {
          setQuickTopicsOpen(false);
          void sendMessage(text, undefined, {
            userText: text, suggestion, category: suggestion?.category, clientRequestId: requestId,
            meta: suggestion?.synthesis ? { exploration360Synthesis: true } : undefined,
          });
        }}
        placeholder={composerPlaceholder}
        isLoading={isInteractionLocked}
        submitting={isLoading}
        isDisabled={messageLimitReached}
        hideInput={messageLimitReached}
        contentMaxWidth={readingWidth}
        transcriptionLocale={transcriptionLocale}
        footer={composerFooter}
        header={composerHeader}
      />
    </>
  );

  return (
    <ChatProvider isStreaming={isInteractionLocked}>
      <ScrollPerfProvider activity={scrollActivity}>
        <LinearGradient colors={gradientColors} style={styles.gradient}>
          {spreadOpen ? (
            <View style={styles.spread}>
              <View style={{ width: `${DREAM_PAGE_SHARE * 100}%` }}>
                <ChatDreamPage dream={dream} image={dreamImage}
                  onAskAboutSymbol={(symbol) => composerRef.current?.prepare({ text: t('dream_chat.ask_about_symbol', { symbol }) })}
                  disabled={!allowSuggestions} />
              </View>
              <View style={styles.spreadConversation}>
                {conversation}
                {/* The reading scrolls up to the screen's edge: the paper veils the status bar. */}
                <LinearGradient pointerEvents="none"
                  colors={[noctalia.screen.background, noctalia.screen.background, `${noctalia.screen.background}00`]}
                  locations={[0, 0.6, 1]}
                  style={[styles.spreadVeil, { height: safeTop + 20 }]} />
              </View>
            </View>
          ) : conversation}
          <ChatTopBar
            title={dream.title.trim() || t('journal.detail.untitled_dream')}
            thumbnail={dreamImage}
            onBack={handleBackPress}
            backLabel={t('journal.back_button')}
            revealAfter={Math.max(0, paintingHeight - 52)}
            backOnly={spreadOpen}
          />
        </LinearGradient>
      </ScrollPerfProvider>
    </ChatProvider>
  );
}

type ComposerFooterProps = {
  colors: ReturnType<typeof useTheme>['colors'];
  mode: ThemeMode;
  messageCounterLabel: string;
  messageLimitReached: boolean;
  messagesRemaining: number;
  freeLimitCopy: { free: number };
  t: (key: string, replacements?: { [k: string]: string | number }) => string;
  tier: string;
  onUpgrade: () => void;
  visible?: boolean;
};

/**
 * ComposerFooter - Message counter and limit warning
 *
 * IMPORTANT: Uses visibility control instead of conditional rendering to prevent
 * Android NullPointerException in ViewGroup.dispatchDraw when animated views
 * are removed mid-animation.
 */
function ComposerFooter({
  colors,
  mode,
  messageCounterLabel,
  messageLimitReached,
  messagesRemaining,
  freeLimitCopy,
  t,
  tier,
  onUpgrade,
  visible = true,
}: ComposerFooterProps) {
  const { isKeyboardVisible } = useKeyboardStateContext();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const footerAnimatedStyle = useAnimatedStyle(() => {
    // Hide when keyboard is visible OR when not visible
    const hidden = isKeyboardVisible.get() || !visible;
    return {
      opacity: withTiming(hidden ? 0 : 1, { duration: 150, easing: EASING.out }),
      transform: [{ translateY: withTiming(hidden ? 8 : 0, { duration: 150, easing: EASING.out }) }],
    };
  }, [isKeyboardVisible, visible]);

  // The last two exchanges take the accent, never an alarm: running out is not an error.
  const isLowRemaining = messagesRemaining <= 2;
  const pillBackground = noctalia.surface.raised;
  const pillBorder = noctalia.surface.border;
  const counterColor = isLowRemaining ? noctalia.accent.text : noctalia.text.primary;

  return (
    <Animated.View
      style={[styles.footerWrapper, !visible && styles.footerWrapperHidden, footerAnimatedStyle]}
      pointerEvents={visible ? 'box-none' : 'none'}
    >
      {!messageLimitReached && (
        <View
          style={[
            styles.messageCounterContainer,
            { backgroundColor: pillBackground, borderColor: pillBorder },
          ]}
        >
          <IconSymbol name="bubble.left.and.bubble.right" size={14} color={counterColor} />
          <Text
            testID={TID.Text.ChatMessageCounter}
            style={[
              styles.messageCounter,
              { color: counterColor },
            ]}
          >
            {messageCounterLabel}
          </Text>
        </View>
      )}

      {/* Offered exchanges used up: guests need an account first, free accounts go to Plus. */}
      {messageLimitReached && tier !== 'plus' && (
        <View
          testID={TID.Text.ChatLimitBanner}
          style={[styles.limitCard, { backgroundColor: noctalia.surface.raised, borderColor: noctalia.surface.borderStrong }]}
        >
          <View style={styles.limitCardContent}>
            <View style={[styles.limitCardIcon, { backgroundColor: noctalia.surface.active }]}>
              <IconSymbol name="sparkles" size={16} color={noctalia.accent.text} />
            </View>
            <View style={styles.limitCardCopy}>
              <Text style={[styles.limitCardTitle, { color: noctalia.text.primary }]}>
                {t('dream_chat.limit_free.title', freeLimitCopy)}
              </Text>
              <Text style={[styles.limitCardBody, { color: noctalia.text.secondary }]}>
                {t(tier === 'guest' ? 'dream_chat.limit_guest.body' : 'dream_chat.limit_free.body', freeLimitCopy)}
              </Text>
            </View>
          </View>
          <GesturePressable
            onPress={onUpgrade}
            testID={TID.Button.ChatLimitUpgrade}
            accessibilityRole="button"
            style={[
              styles.limitCardCta,
              { backgroundColor: noctalia.action.primary, borderColor: noctalia.action.primaryBorder },
            ]}
          >
            <Text style={[styles.limitCardCtaText, { color: noctalia.action.primaryText }]}>
              {t(tier === 'guest' ? 'dream_chat.limit_cta_guest' : 'dream_chat.limit_cta_free')}
            </Text>
          </GesturePressable>
        </View>
      )}

      {/* Plus reaches only the safety limit, with nothing to buy. */}
      {messageLimitReached && tier === 'plus' && (
        <View
          testID={TID.Text.ChatLimitBanner}
          style={[
            styles.limitWarningBanner,
            {
              backgroundColor: noctalia.status.danger.background,
              borderColor: noctalia.status.danger.border,
            },
          ]}
        >
          <View style={styles.limitWarningContent}>
            <IconSymbol name="exclamationmark.circle.fill" size={16} color={noctalia.status.danger.icon} />
            <Text style={[styles.limitWarningText, { color: noctalia.status.danger.text }]}>
              {t('dream_chat.limit_warning')}
            </Text>
          </View>
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  spread: { flex: 1, flexDirection: 'row' },
  spreadConversation: { flex: 1, position: 'relative' },
  // On two facing pages the painting is on the left page: the first block clears the way back.
  spreadHeadSpace: { height: 52 },
  spreadVeil: { position: 'absolute', top: 0, left: 0, right: 0 },
  floatingBackButton: {
    position: 'absolute',
    top: 50,
    left: 20,
    zIndex: 50,
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  errorText: {
    // color: set dynamically
    fontSize: TypeScale.body.fontSize,
    fontFamily: Fonts.outfit.medium,
    textAlign: 'center',
  },
  quotaCheckContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  retryButton: {
    marginTop: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
  retryButtonText: {
    fontSize: TypeScale.body.fontSize,
    fontFamily: Fonts.outfit.bold,
  },
  imageContainer: {
    width: '100%',
    height: 320,
    position: 'relative',
  },
  artworkContainer: {
    width: '100%',
    position: 'relative',
    // Room for the title under the painting: 240 + 80 matches the image frame on a phone.
    paddingBottom: 80,
  },
  dreamImage: {
    width: '100%',
    height: '100%',
  },
  imageGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 120,
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingBottom: 0,
  },
  dreamTitle: {
    fontSize: TypeScale.h2.fontSize,
    fontFamily: Fonts.fraunces.semiBold,
    // color: set dynamically
    lineHeight: 30,
  },
  dreamQuotePreview: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.lora.regularItalic,
    marginTop: 4,
    lineHeight: TypeScale.bodySm.lineHeight,
  },
  imagePlaceholder: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  messagesContainer: {
    flex: 1,
    // backgroundColor: set dynamically
  },
  messagesContent: {
    paddingTop: 0,
  },
  quickCategoriesContainer: {
    marginTop: 16,
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  exploration360Panel: {
    marginTop: 16,
    marginHorizontal: 16,
  },
  retryTargetCard: {
    marginTop: 16,
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  retryTargetTitle: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.bold,
    textTransform: 'uppercase',
  },
  retryTargetBody: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.lora.regularItalic,
    lineHeight: 20,
  },
  retryTargetButton: {
    alignSelf: 'flex-start',
    marginTop: 4,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryTargetButtonText: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.bold,
  },
  quickTopicsToggle: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
  },
  quickCategoriesLabel: {
    fontSize: TypeScale.caption.fontSize,
    fontFamily: Fonts.lora.regularItalic,
    // color: set dynamically
    marginBottom: 10,
  },
  quickCategories: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quickCategoryGlass: {
    overflow: 'hidden',
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  quickCategoryAccent: {
    width: '100%',
    height: 3,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  quickCategoryInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  quickCategoryText: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.medium,
    // color: set dynamically
  },
  decoRuleContainer: {
    alignItems: 'center',
    marginVertical: 0,
  },
  missingDreamBackButton: {
    marginTop: 16,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  missingDreamBackButtonText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
  // Exploration blocked screen
  blockedContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    gap: 20,
  },
  blockedTitle: {
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.h2.fontSize,
    textAlign: 'center',
    marginTop: 16,
  },
  blockedMessage: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.body.fontSize,
    lineHeight: 24,
    textAlign: 'center',
    maxWidth: 320,
  },
  upgradeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 16,
  },
  upgradeButtonText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
  // Message counter
  messageCounterContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '100%',
  },
  messageCounter: {
    flexShrink: 1,
    textAlign: 'center',
    fontFamily: Fonts.outfit.medium,
    fontSize: TypeScale.caption.fontSize,
  },
  limitWarningBanner: {
    width: '100%',
    flexDirection: 'column',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  limitWarningContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  limitWarningText: {
    fontFamily: Fonts.outfit.medium,
    fontSize: TypeScale.bodySm.fontSize,
    flex: 1,
    lineHeight: TypeScale.bodySm.lineHeight,
  },
  limitCard: {
    width: '100%',
    gap: 14,
    padding: 16,
    marginBottom: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  limitCardContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  limitCardIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  limitCardCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  limitCardTitle: {
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.h3.fontSize,
    lineHeight: TypeScale.h3.lineHeight,
  },
  limitCardBody: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: TypeScale.bodySm.lineHeight,
  },
  limitCardCta: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  limitCardCtaText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
  footerWrapper: {
    width: '100%',
    alignItems: 'center',
  },
  footerWrapperHidden: {
    display: 'none',
  },
});
