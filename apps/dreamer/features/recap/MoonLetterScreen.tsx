import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeaderScrollView, useHeaderScroll } from '@/shared/ui/headerStretch';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';
import { useSkyVisible } from '@/apps/dreamer/features/trends/useSkyVisible';
import { MoonEnvelope } from './MoonEnvelope';
import { LetterContents } from './LetterContents';
import { Reveal } from '@/shared/ui/motion';
import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { FullMoonSeal } from '@/apps/dreamer/core/ui/FullMoonSeal';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useAuth } from '@/shared/auth/AuthContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { useQuota } from '@/apps/dreamer/features/quota/useQuota';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { requestAiConsent } from '@/apps/dreamer/core/lib/aiConsent';
import { CONTACT_EMAIL, openContactMail } from '@/apps/dreamer/core/lib/contact';
import { isMockModeEnabled } from '@/shared/platform/env';
import { nearestFullMoon } from '@/apps/dreamer/core/dream/fullMoon';
import { moonLetterTarget } from '@/apps/dreamer/features/recap/moonLetter';
import { buildPaywallHref } from '@/apps/dreamer/features/paywall/route';
import { withFirstDayOrdinal } from '@/apps/dreamer/features/quota/reset';
import { TID } from '@/shared/platform/testIDs';
import { fetchMoonLetter, type MoonLetterResult } from '@/apps/dreamer/features/recap/moonLetterService';

const SYNODIC_MONTH_MS = 29.530588861 * 24 * 60 * 60 * 1000;
/** While another request writes the letter, look again this often, for as long as the api holds it. */
const WRITING_RETRY_MS = 4000;
const WRITING_RETRIES = 45;
/** The letter's reading column. */
const LETTER_MAX_WIDTH = 620;

type State =
  | { kind: 'loading' }
  | { kind: 'consent' }
  | { kind: 'error' }
  | { kind: 'loaded'; result: MoonLetterResult };

/**
 * The full moon letter: once per lunar cycle, a reading of the dreams noted since the
 * previous full moon. Plus reads all of it; a free account reads its opening sentence, the
 * rest stays on the server. Earlier letters are listed below it.
 */
export function MoonLetterScreen() {
  const { sessionGeneration } = useAuth();
  const { fullMoonAt } = useLocalSearchParams<{ fullMoonAt?: string }>();
  return <ScopedLetter key={`${sessionGeneration}:${fullMoonAt ?? 'latest'}`} />;
}

function LetterScreen() {
  const onScroll = useHeaderScroll();
  const [opened, setOpened] = useState(false);
  const { t, currentLang } = useTranslation();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const insets = useSafeAreaInsets();
  const { formatDate, locale } = useLocaleFormatting();
  const { user } = useAuth();
  const { tier } = useQuota();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ fullMoonAt?: string }>();
  const named = typeof params.fullMoonAt === 'string' && params.fullMoonAt ? params.fullMoonAt : undefined;
  // Which letter the screen shows is settled when it opens.
  const [openedAt] = useState(() => Date.now());
  const asked = useMemo(() => moonLetterTarget(named, openedAt), [named, openedAt]);
  const [state, setState] = useState<State>({ kind: 'loading' });
  // Each request, and how many times in a row it found the letter being written.
  const [attempt, setAttempt] = useState({ count: 0, writing: 0 });

  const signedIn = Boolean(user);
  // The api knows the account's plan; only the mock letter asks the app.
  const mockPlus = isMockModeEnabled() && tier === 'plus';
  const askConsent = useEffectEvent(() => requestAiConsent(t));
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    void (async () => {
      setState((current) => (current.kind === 'loaded' ? current : { kind: 'loading' }));
      // This cycle's letter may be written now: the dreams go to the AI only with consent.
      if (!asked && !(await askConsent())) {
        if (!controller.signal.aborted) setState({ kind: 'consent' });
        return;
      }
      try {
        const result = await fetchMoonLetter({ lang: currentLang, fullMoonAt: asked, mockPlus, mockOwner: user?.id, signal: controller.signal });
        if (controller.signal.aborted) return;
        if (result.reason === 'writing' && attempt.writing < WRITING_RETRIES) {
          timer = setTimeout(() => setAttempt((value) => ({ count: value.count + 1, writing: value.writing + 1 })), WRITING_RETRY_MS);
          return;
        }
        setState({ kind: 'loaded', result });
      } catch {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      }
    })();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [asked, attempt, currentLang, mockPlus, signedIn, user?.id]);

  const retry = useCallback(() => setAttempt((value) => ({ count: value.count + 1, writing: 0 })), []);
  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), []);
  const day = useCallback((iso: string) => withFirstDayOrdinal(formatDate(Date.parse(iso), { day: 'numeric', month: 'long' }), locale), [formatDate, locale]);

  const result = state.kind === 'loaded' ? state.result : null;
  const letter = result?.letter ?? null;
  const fullMoonAt = result?.fullMoonAt ?? asked;
  const { ref: sealRef, onLayout: onSealLayout, visible: sealVisible } = useSkyVisible(Boolean(letter && !letter.locked));
  const closingIndex = 2;

  // A return from an earlier letter can also bring a newly saved reply.
  const refreshOnFocus = Boolean(letter?.locked || result?.previous.length);
  useEffect(() => (refreshOnFocus ? navigation.addListener('focus', retry) : undefined), [refreshOnFocus, navigation, retry]);

  // The reference lets us find the reported letter.
  const report = useCallback(() => {
    if (!letter) return;
    void openContactMail({
      subject: t('journal.detail.report.subject'),
      body: t('moon_letter.report.body', { reference: letter.fullMoonAt }),
      unavailableTitle: t('journal.detail.report.button'),
      unavailableMessage: t('contact.mail_unavailable', { email: CONTACT_EMAIL }),
    });
  }, [letter, t]);

  const message = (text: string, action?: { label: string; onPress: () => void; testID: string }) => (
    <View className="gap-4 rounded-[20px] border border-line bg-ink-card p-5">
      <Text className="font-sans text-body leading-[24px] text-ivory">{text}</Text>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" testID={action.testID}
          className="min-h-[48px] items-center justify-center rounded-full bg-champagne px-5 active:opacity-80">
          <Text className="font-sans-bold text-body text-on-champagne">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View className="flex-1 bg-ink" testID={TID.Screen.MoonLetter}>
      <NoctaliaScreenHeader titleKey="moon_letter.title" contentMaxWidth={LETTER_MAX_WIDTH} actions={[{
        icon: 'chevron.left',
        accessibilityLabel: t('navigation.back'),
        testID: TID.Button.MoonLetterBack,
        onPress: back,
      }]} />
      <HeaderScrollView className="flex-1" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}>
        <View className="gap-6 px-6 pt-4" style={{ maxWidth: LETTER_MAX_WIDTH, width: '100%', alignSelf: 'center' }}>
          <View className="flex-row items-center gap-3">
            <FullMoonSeal size={30} />
            {fullMoonAt ? (
              <Text className="font-sans-medium text-overline uppercase text-ivory-muted">
                {t('moon_letter.date', { date: day(fullMoonAt) })}
              </Text>
            ) : null}
          </View>

          {!signedIn ? message(t('moon_letter.account_needed'))
            : state.kind === 'loading' ? (
              <View className="flex-row items-center gap-3 py-6" testID={TID.Text.MoonLetterLoading}>
                <ActivityIndicator color={noctalia.accent.text} />
                <Text className="flex-1 font-serif-italic text-body leading-[24px] text-ivory-muted">{t('moon_letter.loading')}</Text>
              </View>
            ) : state.kind === 'consent' ? message(t('moon_letter.consent_needed'), { label: t('moon_letter.consent_cta'), onPress: retry, testID: TID.Button.MoonLetterRetry })
            : state.kind === 'error' ? message(t('moon_letter.error'), { label: t('moon_letter.retry'), onPress: retry, testID: TID.Button.MoonLetterRetry })
            : letter ? (
              <View className="gap-5" testID={TID.Component.MoonLetter}>
                {!letter.locked ? (
                  <View ref={sealRef} onLayout={onSealLayout} collapsable={false}>
                    <MoonEnvelope opened={opened} onOpen={() => setOpened(true)} inView={sealVisible} />
                  </View>
                ) : null}
                <Reveal index={0}>
                  <Text className="font-serif text-[22px] leading-[32px] text-ivory" testID={TID.Text.MoonLetterOpening}>{letter.opening}</Text>
                </Reveal>
                {letter.locked ? (
                  <Reveal index={1} className="gap-4 border-t border-line pt-5">
                    <Text className="font-sans text-body leading-[24px] text-ivory-muted">{t('moon_letter.locked.body')}</Text>
                    <Pressable onPress={() => router.push(buildPaywallHref('direct'))} accessibilityRole="button"
                      testID={TID.Button.MoonLetterPlus}
                      className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-full bg-champagne px-5 active:opacity-80">
                      <IconSymbol name="sparkles" size={18} color={noctalia.action.primaryText} />
                      <Text className="font-sans-bold text-body text-on-champagne">{t('moon_letter.locked.cta')}</Text>
                    </Pressable>
                  </Reveal>
                ) : opened && user ? (
                  <LetterContents key={letter.fullMoonAt} letter={letter} owner={user.id}
                    lastReply={result?.previous[0]?.reply} />
                ) : null}
                {letter.locked || !opened || !user ? (
                  <Reveal index={closingIndex}>
                    <Text className="font-sans text-caption text-ivory-muted">
                      {t('moon_letter.footer', { count: letter.dreamCount })}
                    </Text>
                  </Reveal>
                ) : null}
                <Reveal index={closingIndex}>
                  <Pressable onPress={report} accessibilityRole="link" testID={TID.Button.MoonLetterReport}
                    hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
                    className="min-h-[44px] flex-row items-center gap-1.5 self-start active:opacity-70">
                    <IconSymbol name="flag" size={15} color={noctalia.text.tertiary} />
                    <Text className="font-sans text-[13px] text-ivory-muted">{t('journal.detail.report.button')}</Text>
                  </Pressable>
                </Reveal>
              </View>
            ) : result?.reason === 'too_few_dreams' ? message(
              t('moon_letter.too_few', {
                min: result.minDreams,
                count: result.dreamCount ?? 0,
                date: day(new Date(nearestFullMoon(Date.parse(result.fullMoonAt) + SYNODIC_MONTH_MS)).toISOString()),
              }),
              { label: t('moon_letter.too_few_cta'), onPress: () => router.push('/recording'), testID: TID.Button.MoonLetterRecord },
            )
            : result?.reason === 'writing' ? message(t('moon_letter.still_writing'), { label: t('moon_letter.retry'), onPress: retry, testID: TID.Button.MoonLetterRetry })
            : message(t('moon_letter.not_written'))}

          {result && result.previous.length > 0 ? (
            <View className="gap-1 pt-4">
              <Text className="pb-2 font-sans-medium text-overline uppercase text-ivory-muted">{t('moon_letter.previous')}</Text>
              {result.previous.map((entry) => (
                <Pressable key={entry.fullMoonAt} accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/moon-letter', params: { fullMoonAt: entry.fullMoonAt } })}
                  testID={`${TID.Button.MoonLetterPrevious}.${entry.fullMoonAt}`}
                  className="min-h-[64px] flex-row items-center gap-3 border-t border-line py-4 active:opacity-70">
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="font-sans-medium text-caption text-ivory-muted">{t('moon_letter.date', { date: day(entry.fullMoonAt) })}</Text>
                    <Text numberOfLines={2} className="font-serif text-body leading-[22px] text-ivory">{entry.opening}</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={18} color={noctalia.text.tertiary} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </HeaderScrollView>
    </View>
  );
}

const ScopedLetter = withHeaderScroll(LetterScreen, { veil: false });
