import {
  RNHostView,
} from '@expo/ui';
import React, { useEffect, useState, type ReactElement } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type TextStyle,
} from 'react-native';

import { QAMasterStatus } from '@/apps/dreamer/core/qa/QAMasterStatus';
import { installedReleaseNotes } from '@/apps/dreamer/core/releaseNotes';
import { WhatsNewModal } from '@/apps/dreamer/core/ui/WhatsNewModal';
import { getQaRevision } from '@/shared/platform/appVersion';
import { isOnboardingFeatureSheetsEnabled } from '@/shared/platform/env';
import { PressableScale } from '@/shared/ui/motion';
import { DateTimePicker } from '@/shared/ui/DateTimePicker';
import {
  BottomSheet,
} from '@/shared/ui/BottomSheet';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens, type NoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';
import { SettingsSection } from './SettingsSection';
import { SettingsToggle } from './SettingsToggle';
import { useAutomaticThemeIcon } from './useAutomaticThemeIcon';
import { useSignatureSoundsPreference } from './useSignatureSoundsPreference';

import {
  getDateFromTime,
  useNotificationSettingsController,
} from './useNotificationSettingsController';
import {
  type SettingsPreferenceController,
  useSettingsPreferences,
} from './useSettingsPreferences';
import { TypeScale } from '@/shared/design/typeScale';
type SettingsFieldGroupProps = {
  account: ReactElement;
  appVersionLabel?: string;
  bottomPadding: number;
  legal?: ReactElement;
  /** Opens the welcome story again; the saved onboarding is left as it is. */
  onReplayOnboarding?: () => void;
  /** Opens the store page to write a review; absent where there is no store (web). */
  onRateApp?: () => void;
  footer?: ReactElement;
  onOpenSubscription: () => void;
  quota: ReactElement;
  subscriptionSubtitle: string;
  subscriptionTitle: string;
};

/**
 * Values `className` cannot reach.
 *
 * The web time input is a DOM node, not a React Native view;
 * `fontVariant` has no utility.
 */
const TABULAR_NUMS_STYLE: TextStyle = { fontVariant: ['tabular-nums'] };
const WEB_TIME_PICKER_STYLE = {
  backgroundColor: 'transparent',
  borderWidth: 0,
  fontFamily: 'Outfit_700Bold',
  fontSize: TypeScale.h1.fontSize,
  minHeight: 48,
  textAlign: 'center',
  width: '100%',
} as const;

/** Settings rows are stacked edge to edge; hit slop would overlap the neighbouring row. */
const NO_HIT_SLOP = 0;

const ROW_CLASS = 'min-h-[64px] w-full flex-row items-center gap-3 py-3';
const RITUAL_ROW_CLASS = ROW_CLASS;
const ROW_LABEL_CLASS = 'min-w-0 flex-1 font-sans text-body leading-[20px] text-ivory';
const ROW_VALUE_CLASS = 'max-w-[36%] shrink font-sans text-body leading-[20px] text-right text-ivory-muted';
const SHEET_HEADER_CLASS = 'mb-[18px] flex-row items-center gap-3';
const SHEET_HEADER_ICON_CLASS =
  'h-11 w-11 items-center justify-center rounded-[22px] border border-champagne-soft bg-ink-soft';
const SHEET_TITLE_CLASS = 'font-display-semibold text-h2 leading-[28px] text-ivory';
const SHEET_SUBTITLE_CLASS = 'font-sans text-body-sm leading-[18px] text-ivory-muted';
const SHEET_CONTENT_CLASS = 'px-gutter pt-2 pb-6';
const DONE_BUTTON_CLASS = 'mt-2 items-center rounded-sm bg-champagne py-2';
const DONE_BUTTON_LABEL_CLASS = 'font-sans-bold text-body text-on-champagne';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

type PreferenceKind = 'theme' | 'language' | 'journal';

type PreferenceSheetProps<T extends string> = {
  controller: SettingsPreferenceController<T>;
  isPresented: boolean;
  kind: PreferenceKind;
  onDismiss: () => void;
  testID: string;
};

const PREFERENCE_HEADER_ICONS = {
  theme: 'sun.max.fill',
  language: 'globe',
  journal: 'book.closed.fill',
} as const;

function getPreferenceOptionIcon(kind: PreferenceKind, value: string, automaticThemeIcon: ReturnType<typeof useAutomaticThemeIcon>) {
  if (kind === 'theme') {
    if (value === 'light') return 'sun.max.fill' as const;
    if (value === 'dark') return 'moon.stars.fill' as const;
    return automaticThemeIcon;
  }
  if (kind === 'journal') {
    return value === 'compact'
      ? 'list.bullet.rectangle.fill' as const
      : 'rectangle.stack.fill' as const;
  }
  return 'globe' as const;
}

function PreferenceSheet<T extends string>({
  controller,
  isPresented,
  kind,
  onDismiss,
  testID,
}: PreferenceSheetProps<T>) {
  const { t } = useTranslation();
  const automaticThemeIcon = useAutomaticThemeIcon();
  const { colors, mode } = useTheme();
  const noctalia = getNoctaliaDesignTokens(colors, mode);

  return (
    <BottomSheet
      visible={isPresented}
      onClose={onDismiss}
      dismissBehavior={controller.saving ? 'none' : 'pan'}
      className={SHEET_CONTENT_CLASS}
      testID={`${testID}.sheet`}
    >
      <View className={SHEET_HEADER_CLASS}>
        <View className={SHEET_HEADER_ICON_CLASS}>
          <IconSymbol
            name={PREFERENCE_HEADER_ICONS[kind]}
            size={24}
            color={noctalia.accent.text}
          />
        </View>
        <View className="flex-1 gap-0.5">
          <Text className={SHEET_TITLE_CLASS}>
            {controller.title}
          </Text>
          <Text className={SHEET_SUBTITLE_CLASS}>
            {controller.description}
          </Text>
        </View>
        <PressableScale
          accessibilityLabel={t('common.cancel')}
          accessibilityRole="button"
          onPress={onDismiss}
          className="h-9 w-9 items-center justify-center rounded-[18px] bg-ink-soft"
        >
          <IconSymbol name="xmark" size={20} color={noctalia.text.secondary} />
        </PressableScale>
      </View>

      <View
        accessibilityLabel={controller.title}
        accessibilityRole="radiogroup"
        className="overflow-hidden rounded-lg border border-line-strong bg-ink-card"
      >
          {controller.options.map((option, index) => {
            const selectOption = () => {
              if (controller.saving) return;
              void controller.select(option.value).then(onDismiss);
            };

            return (
              <PressableScale
                accessibilityHint={option.description.replace(/\s+/g, ' ')}
                accessibilityLabel={option.label}
                accessibilityRole="radio"
                accessibilityState={{ checked: option.current, disabled: controller.saving }}
                {...(Platform.OS === 'web' ? { 'aria-checked': option.current } : {})}
                disabled={controller.saving}
                key={option.value}
                onPress={selectOption}
                hitSlop={NO_HIT_SLOP}
                className={cx(
                  'min-h-[66px] flex-row items-center gap-3 px-3.5 py-2.5',
                  index < controller.options.length - 1 && 'border-b border-b-line',
                  option.current && 'bg-ink-active'
                )}
                testID={option.testID ?? `${testID}.option.${option.value}`}
              >
                <View
                  className={cx(
                    'h-9 w-9 items-center justify-center rounded-[18px]',
                    option.current ? 'bg-champagne' : 'bg-ink-soft'
                  )}
                >
                  <IconSymbol
                    name={getPreferenceOptionIcon(kind, option.value, automaticThemeIcon)}
                    size={20}
                    color={option.current
                      ? noctalia.action.primaryText
                      : noctalia.accent.text}
                  />
                </View>
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text
                    className={cx(
                      'text-body leading-[19px] text-ivory',
                      option.current ? 'font-sans-bold' : 'font-sans-medium'
                    )}
                  >
                    {option.label}
                  </Text>
                  <Text className="font-sans text-caption text-ivory-muted">
                    {option.description}
                  </Text>
                </View>
                <View
                  className={cx(
                    'h-5 w-5 items-center justify-center rounded-[10px] border-[1.5px]',
                    option.current ? 'border-champagne' : 'border-ivory-faint'
                  )}
                >
                  {option.current ? (
                    <View className="h-2.5 w-2.5 rounded-[5px] bg-champagne" />
                  ) : null}
                </View>
              </PressableScale>
            );
          })}
      </View>
    </BottomSheet>
  );
}

type PreferenceRowProps = {
  icon: 'sun.max.fill' | 'globe' | 'book.closed.fill' | 'arrow.clockwise' | 'star.fill' | 'sparkles';
  isLast?: boolean;
  label: string;
  noctalia: NoctaliaDesignTokens;
  onPress: () => void;
  testID: string;
  value?: string;
  wideValue?: boolean;
};

function PreferenceRow({
  icon,
  isLast = false,
  label,
  noctalia,
  onPress,
  testID,
  value,
  wideValue = false,
}: PreferenceRowProps) {
  const { width, fontScale } = useContentWindow();
  const stackCopy = width < 375 || fontScale >= 1.3;
  return (
    <PressableScale
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={NO_HIT_SLOP}
      className={cx(ROW_CLASS, stackCopy && 'py-3', !isLast && 'border-b border-b-line')}
      testID={testID}
    >
      <IconSymbol name={icon} size={21} color={noctalia.accent.text} />
      {stackCopy ? (
        <View className="min-w-0 flex-1 gap-1">
          <Text className="font-sans text-body leading-[20px] text-ivory">{label}</Text>
          {value ? <Text className="font-sans text-body leading-[20px] text-ivory-muted">{value}</Text> : null}
        </View>
      ) : (
        <>
          <Text className={ROW_LABEL_CLASS}>{label}</Text>
          {value ? <Text
            numberOfLines={1}
            className={cx(ROW_VALUE_CLASS, wideValue && 'max-w-[48%]')}
          >
            {value}
          </Text> : null}
        </>
      )}
      <IconSymbol name="chevron.right" size={20} color={noctalia.text.tertiary} />
    </PressableScale>
  );
}

/**
 * Wrapper for the settings React Native content.
 *
 * On Android (Jetpack Compose) and web the content lives inside the @expo/ui
 * `Host` through `RNHostView`. On iOS the SwiftUI `RNHostView` only attaches
 * its touch handler to the hosted RN view during SwiftUI `onAppear`; when the
 * RN subtree mounts after that (the normal order for this screen) the whole
 * settings content renders but never receives touches. The content here is
 * plain React Native, so iOS renders it directly and skips the SwiftUI host.
 */
function SettingsContentHost({ children, testID }: { children: ReactElement; testID?: string }) {
  if (Platform.OS === 'ios') {
    return (
      <View className="w-full flex-1" testID={testID}>
        {children}
      </View>
    );
  }
  // The host fills its parent by default. Percentage dimensions are converted
  // to numeric Compose modifiers by Expo 58 and would crash Android composition.
  return (
    <RNHostView testID={testID}>
      {children}
    </RNHostView>
  );
}

export function SettingsFieldGroup({
  account,
  appVersionLabel,
  bottomPadding,
  legal,
  onReplayOnboarding,
  onRateApp,
  footer,
  onOpenSubscription,
  quota,
  subscriptionSubtitle,
  subscriptionTitle,
}: SettingsFieldGroupProps) {
  const qaRevision = getQaRevision();
  const { colors, mode } = useTheme();
  const { t } = useTranslation();
  const noctalia = getNoctaliaDesignTokens(colors, mode);
  const { theme, language, journalLayout } = useSettingsPreferences();
  const notifications = useNotificationSettingsController();
  const sounds = useSignatureSoundsPreference();
  const { releases } = installedReleaseNotes();
  const [showHistory, setShowHistory] = useState(false);
  const [openPreference, setOpenPreference] = useState<PreferenceKind | null>(null);
  const [activeTimePicker, setActiveTimePicker] = useState<'weekday' | 'weekend' | null>(null);
  const weekdayPickerVisible = activeTimePicker !== null;
  const setWeekdayPickerVisible = (visible: boolean) => setActiveTimePicker(visible ? 'weekday' : null);

  useEffect(() => {
    if (Platform.OS !== 'android' || !openPreference) {
      return;
    }

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpenPreference(null);
      return true;
    });

    return () => subscription.remove();
  }, [openPreference]);

  const { weekdayEnabled, weekdayTime, weekendEnabled, weekendTime } = notifications.settings;
  const activePickerTime =
    activeTimePicker === 'weekend' ? notifications.settings.weekendTime : notifications.settings.weekdayTime;
  const setActivePickerTime = (date: Date | undefined) =>
    activeTimePicker === 'weekend'
      ? notifications.setWeekendTime(date)
      : notifications.setWeekdayTime(date);
  const activePickerTitle =
    activeTimePicker === 'weekend'
      ? t('settings.rituals.weekend_reminder_time')
      : t('settings.rituals.reminder_time');

  const weeklyRecapEnabled = notifications.settings.weeklyRecapEnabled === true;
  const toggleWeeklyRecap = () => {
    void notifications.toggleWeeklyRecap(!weeklyRecapEnabled);
  };
  const streakRiskEnabled = notifications.settings.streakRiskEnabled === true;
  const toggleStreakRisk = () => {
    void notifications.toggleStreakRisk(!streakRiskEnabled);
  };
  const inactivityNudgeEnabled = notifications.settings.inactivityNudgeEnabled === true;
  const toggleInactivityNudge = () => {
    void notifications.toggleInactivityNudge(!inactivityNudgeEnabled);
  };

  return (
    <>
      <SettingsContentHost testID="settings-editorial-host">
        <ScrollView
          contentContainerClassName="gap-6 px-gutter pt-5"
          contentContainerStyle={{ paddingBottom: Math.max(bottomPadding, 112) }}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          className="w-full flex-1"
          testID="settings-field-group"
        >
          <SettingsSection title={t('settings.section.account')} testID="settings-section-account">
            {account}
          </SettingsSection>

          <SettingsSection
            title={t('settings.section.experience')}
            testID="settings-section-preferences"
          >
            <PreferenceRow
              icon="sun.max.fill"
              label={theme.title}
              noctalia={noctalia}
              onPress={() => setOpenPreference('theme')}
              testID="settings-theme-choice"
              value={theme.currentLabel}
            />
            <PreferenceRow
              icon="book.closed.fill"
              label={journalLayout.title}
              noctalia={noctalia}
              onPress={() => setOpenPreference('journal')}
              testID="settings-journal-layout-choice"
              value={journalLayout.currentLabel}
            />
            {/* The web plays no signature sound, so it offers no switch for them. */}
            {Platform.OS !== 'web' ? (
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: sounds.enabled }}
                aria-checked={sounds.enabled}
                onPress={() => sounds.toggle(!sounds.enabled)}
                className={`${ROW_CLASS} border-b border-b-line`}
                testID={TID.Button.SettingsSignatureSoundsToggle}
              >
                <IconSymbol name="speaker.wave.2.fill" size={21} color={noctalia.accent.text} />
                <View className="flex-1 gap-0.5">
                  <Text className={`${ROW_LABEL_CLASS} flex-[0]`}>
                    {t('settings.sounds.title')}
                  </Text>
                  <Text className="text-caption text-ivory-faint">
                    {t('settings.sounds.hint')}
                  </Text>
                </View>
                <SettingsToggle onValueChange={sounds.toggle} value={sounds.enabled} />
              </Pressable>
            ) : null}
            {releases.length > 0 && (
              <PreferenceRow
                icon="sparkles"
                label={t('release_notes.history')}
                value={releases[0].version}
                noctalia={noctalia}
                onPress={() => setShowHistory(true)}
                testID={TID.Button.SettingsWhatsNew}
              />
            )}
            <PreferenceRow
              icon="globe"
              isLast={!onReplayOnboarding && !onRateApp}
              label={language.title}
              noctalia={noctalia}
              onPress={() => setOpenPreference('language')}
              testID="settings-language-choice"
              value={language.currentLabel}
            />
            {/* Replays the welcome story without changing the saved onboarding. */}
            {onReplayOnboarding ? <PreferenceRow
              icon="arrow.clockwise"
              isLast={!onRateApp}
              label={t(isOnboardingFeatureSheetsEnabled() ? 'settings.onboarding_replay' : 'settings.intro_replay')}
              noctalia={noctalia}
              onPress={onReplayOnboarding}
              testID="settings-onboarding-replay"
            /> : null}
            {onRateApp ? <PreferenceRow
              icon="star.fill"
              isLast
              label={t(Platform.OS === 'android' ? 'settings.feedback.play' : 'settings.rate_app')}
              noctalia={noctalia}
              onPress={onRateApp}
              testID="settings-rate-app"
            /> : null}
          </SettingsSection>

          <>
              <SettingsSection
                title={t('settings.section.rituals')}
                testID="settings-section-notifications"
              >
                {!notifications.isLoading && !notifications.unsupported && !notifications.hasPermissions ? (
                  <View
                    accessibilityLiveRegion="polite"
                    accessibilityRole="alert"
                    className="mt-3 mb-2 flex-row items-center gap-2.5 rounded-md border border-warning-line bg-warning px-3 py-2.5"
                  >
                    <IconSymbol
                      name="exclamationmark.triangle.fill"
                      size={18}
                      color={noctalia.status.warning.icon}
                    />
                    <Text
                      className="flex-1 font-sans-medium text-body-sm leading-[18px] text-warning-on"
                      testID="text.settings.notificationsPermissionWarning"
                    >
                      {t('notifications.warning.permissions')}
                    </Text>
                  </View>
                ) : null}
                {([
                  {
                    period: 'weekday', label: t('settings.rituals.reminders'),
                    enabled: weekdayEnabled, time: weekdayTime, toggle: notifications.toggleWeekday,
                    toggleID: 'settings-notifications-reminder-toggle',
                    timeLabel: t('settings.rituals.reminder_time'),
                  },
                  {
                    period: 'weekend', label: t('settings.rituals.weekend_reminders'),
                    enabled: weekendEnabled, time: weekendTime, toggle: notifications.toggleWeekend,
                    toggleID: 'settings-notifications-weekend-toggle',
                    timeLabel: t('settings.rituals.weekend_reminder_time'),
                  },
                ] as const).map(({ period, enabled, time, toggle, label, toggleID, timeLabel }) => (
                  <View key={period} className={cx(RITUAL_ROW_CLASS, period === 'weekday' && 'border-b border-b-line')}>
                    {enabled || period === 'weekday' ? (
                      <PressableScale
                        accessibilityRole="button"
                        accessibilityLabel={`${label}, ${timeLabel}, ${time}`}
                        onPress={() => setActiveTimePicker(period)}
                        hitSlop={NO_HIT_SLOP}
                        className="min-h-11 flex-1 flex-row flex-wrap items-center gap-2"
                        testID={`settings-notifications-${period}-time`}
                      >
                        <Text className="font-sans text-body leading-[20px] text-ivory">{label}</Text>
                        <View className="flex-row items-center gap-1 rounded-full bg-ink-soft px-3 py-2">
                          <IconSymbol name="clock" size={16} color={noctalia.accent.text} />
                          <Text className="font-sans-medium text-body text-ivory">{time}</Text>
                        </View>
                      </PressableScale>
                    ) : (
                      <Text className={ROW_LABEL_CLASS}>
                        {label}<Text className="text-ivory-muted"> · {time}</Text>
                      </Text>
                    )}
                    <Pressable
                      accessibilityRole="switch"
                      accessibilityLabel={label}
                      accessibilityState={{ checked: enabled }}
                      aria-checked={enabled}
                      onPress={() => { void toggle(!enabled); }}
                      className="min-h-11 justify-center"
                      testID={toggleID}
                    >
                      <SettingsToggle onValueChange={(value) => { void toggle(value); }} value={enabled} />
                    </Pressable>
                  </View>
                ))}
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: weeklyRecapEnabled }}
                  aria-checked={weeklyRecapEnabled}
                  onPress={toggleWeeklyRecap}
                  className={`${RITUAL_ROW_CLASS} border-t border-t-line`}
                  testID="settings-notifications-weekly-recap-toggle"
                >
                  <IconSymbol name="calendar" size={21} color={noctalia.accent.text} />
                  <View className="flex-1 gap-0.5">
                    <Text className={`${ROW_LABEL_CLASS} flex-[0]`}>
                      {t('settings.rituals.weekly_recap')}
                    </Text>
                    <Text className="text-caption text-ivory-faint">
                      {t('settings.rituals.weekly_recap_hint')}
                    </Text>
                  </View>
                  <SettingsToggle
                    onValueChange={(enabled) => {
                      void notifications.toggleWeeklyRecap(enabled);
                    }}
                    value={weeklyRecapEnabled}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: streakRiskEnabled }}
                  aria-checked={streakRiskEnabled}
                  onPress={toggleStreakRisk}
                  className={`${RITUAL_ROW_CLASS} border-t border-t-line`}
                  testID={TID.Button.SettingsStreakRiskToggle}
                >
                  <IconSymbol name="flame.fill" size={21} color={noctalia.accent.text} />
                  <View className="flex-1 gap-0.5">
                    <Text className={`${ROW_LABEL_CLASS} flex-[0]`}>
                      {t('settings.rituals.streak_risk')}
                    </Text>
                    <Text className="text-caption text-ivory-faint">
                      {t('settings.rituals.streak_risk_hint')}
                    </Text>
                  </View>
                  <SettingsToggle
                    onValueChange={(enabled) => {
                      void notifications.toggleStreakRisk(enabled);
                    }}
                    value={streakRiskEnabled}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: inactivityNudgeEnabled }}
                  aria-checked={inactivityNudgeEnabled}
                  onPress={toggleInactivityNudge}
                  className={`${RITUAL_ROW_CLASS} border-t border-t-line`}
                  testID={TID.Button.SettingsInactivityNudgeToggle}
                >
                  <IconSymbol name="moon.stars.fill" size={21} color={noctalia.accent.text} />
                  <View className="flex-1 gap-0.5">
                    <Text className={`${ROW_LABEL_CLASS} flex-[0]`}>
                      {t('settings.rituals.inactivity_nudge')}
                    </Text>
                    <Text className="text-caption text-ivory-faint">
                      {t('settings.rituals.inactivity_nudge_hint')}
                    </Text>
                  </View>
                  <SettingsToggle
                    onValueChange={(enabled) => {
                      void notifications.toggleInactivityNudge(enabled);
                    }}
                    value={inactivityNudgeEnabled}
                  />
                </Pressable>
                {!notifications.unsupported && notifications.notificationsEnabled ? (
                  <View className="flex-col items-start gap-0.5 px-4 pt-2.5 pb-3">
                    <Text
                      className="text-body-sm leading-[18px] text-ivory-faint"
                      testID="text.settings.nextReminder"
                    >
                      {notifications.nextReminderText}
                    </Text>
                    <PressableScale
                      accessibilityRole="button"
                      onPress={() => void notifications.sendTest()}
                      className="px-0 py-1.5"
                      testID="settings-notifications-send-test"
                    >
                      <Text className="font-semibold text-body-sm text-champagne-on">
                        {t('notifications.button.test')}
                      </Text>
                    </PressableScale>
                  </View>
                ) : null}
              </SettingsSection>

              <SettingsSection
                title={t('settings.quota.title')}
                testID="settings-section-quota"
              >
                <View className="py-4">{quota}</View>
                <PressableScale
                  accessibilityRole="button"
                  onPress={onOpenSubscription}
                  hitSlop={NO_HIT_SLOP}
                  className="min-h-16 w-full flex-row items-center gap-3 border-t border-line py-3"
                  testID="settings-section-subscription"
                >
                  <IconSymbol name="sparkles" size={24} color={noctalia.accent.text} />
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="font-sans-medium text-body leading-[20px] text-ivory">
                      {subscriptionTitle}
                    </Text>
                    <Text className="font-sans text-body-sm leading-[18px] text-ivory-muted">
                      {subscriptionSubtitle}
                    </Text>
                  </View>
                  <IconSymbol name="chevron.right" size={20} color={noctalia.text.tertiary} />
                </PressableScale>
              </SettingsSection>
          </>

          {legal}
          {footer}

          {appVersionLabel ? (
            <View className="flex-row flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-2.5" testID="settings-app-version">
              <Text
                selectable
                className="text-center font-sans text-caption tracking-[0.2px] text-ivory-faint"
                style={TABULAR_NUMS_STYLE}
              >
                {appVersionLabel}
              </Text>
              {__DEV__ && qaRevision ? <QAMasterStatus key={qaRevision} revision={qaRevision} /> : null}
            </View>
          ) : null}
        </ScrollView>
      </SettingsContentHost>

      {showHistory && (
        <WhatsNewModal releases={releases} onClose={() => setShowHistory(false)} />
      )}
      <PreferenceSheet
        controller={theme}
        isPresented={openPreference === 'theme'}
        kind="theme"
        onDismiss={() => setOpenPreference(null)}
        testID="settings-theme-choice"
      />
      <PreferenceSheet
        controller={journalLayout}
        isPresented={openPreference === 'journal'}
        kind="journal"
        onDismiss={() => setOpenPreference(null)}
        testID="settings-journal-layout-choice"
      />
      <PreferenceSheet
        controller={language}
        isPresented={openPreference === 'language'}
        kind="language"
        onDismiss={() => setOpenPreference(null)}
        testID="settings-language-choice"
      />

      {Platform.OS === 'ios' ? (
        <BottomSheet
          visible={weekdayPickerVisible}
          onClose={() => setWeekdayPickerVisible(false)}
          testID="settings-notifications-weekday-sheet"
        >
            <View
              className="w-full"
            >
              <DateTimePicker
                display="spinner"
                mode="time"
                onValueChange={(_event, date) => void setActivePickerTime(date)}
                testID="settings-notifications-weekday-picker"
                themeVariant={mode}
                value={getDateFromTime(activePickerTime)}
              />
              <PressableScale
                accessibilityRole="button"
                onPress={() => setWeekdayPickerVisible(false)}
                className={DONE_BUTTON_CLASS}
              >
                <Text className={DONE_BUTTON_LABEL_CLASS}>
                  {t('notifications.button.done')}
                </Text>
              </PressableScale>
            </View>
        </BottomSheet>
      ) : null}

      {Platform.OS === 'web' ? (
        <BottomSheet
          visible={weekdayPickerVisible}
          onClose={() => setWeekdayPickerVisible(false)}
          className={SHEET_CONTENT_CLASS}
          testID="settings-notifications-weekday-sheet"
        >
          <View className={SHEET_HEADER_CLASS}>
            <View className={SHEET_HEADER_ICON_CLASS}>
              <IconSymbol name="clock" size={24} color={noctalia.accent.text} />
            </View>
            <View className="flex-1 gap-0.5">
              <Text className={SHEET_TITLE_CLASS}>
                {activePickerTitle}
              </Text>
              <Text className={SHEET_SUBTITLE_CLASS}>
                {notifications.nextReminderText}
              </Text>
            </View>
          </View>
          <View className="mb-4 items-center rounded-lg border border-line-strong bg-ink-card p-4">
            <DateTimePicker
              mode="time"
              onValueChange={(_event, date) => void setActivePickerTime(date)}
              style={{
                ...WEB_TIME_PICKER_STYLE,
                color: noctalia.text.primary,
                colorScheme: mode,
              } as never}
              testID="settings-notifications-weekday-picker"
              value={getDateFromTime(activePickerTime)}
            />
          </View>
          <PressableScale
            accessibilityRole="button"
            onPress={() => setWeekdayPickerVisible(false)}
            className={DONE_BUTTON_CLASS}
          >
            <Text className={DONE_BUTTON_LABEL_CLASS}>
              {t('notifications.button.done')}
            </Text>
          </PressableScale>
        </BottomSheet>
      ) : null}

      {Platform.OS === 'android' && weekdayPickerVisible ? (
        <RNHostView matchContents>
          <View className="w-px">
            <DateTimePicker
              display="default"
              is24Hour
              mode="time"
              onDismiss={() => setWeekdayPickerVisible(false)}
              onValueChange={(_event, date) => {
                void setActivePickerTime(date);
                setWeekdayPickerVisible(false);
              }}
              presentation="dialog"
              testID="settings-notifications-weekday-picker"
              value={getDateFromTime(activePickerTime)}
            />
          </View>
        </RNHostView>
      ) : null}
    </>
  );
}
