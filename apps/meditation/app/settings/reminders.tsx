import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, ScrollView, View, useWindowDimensions } from 'react-native';

import { ReminderOrbitalClock } from '@/components/onboarding/ReminderOrbitalClock';
import { SelectableCard } from '@/components/onboarding/SelectableCard';
import { ArtworkGlassPanel, BackLink, Button, Chip, Text } from '@/components/ui';
import { WorldPage } from '@/components/worlds/WorldPage';
import { useTranslation } from '@/context/LanguageContext';
import { useSettings } from '@/context/SettingsContext';
import { useWorld } from '@/context/WorldContext';
import {
  formatHour,
  formatTimeEntry,
  nextOccurrence,
  parseTimeEntry,
  shiftTime,
  toggleReminderDay,
  WEEKDAYS,
} from '@/lib/reminders';
import { TID } from '@/lib/testIDs';
import { requestPermission, syncReminders } from '@/services/notificationService';

const SLOTS = [
  { hour: 20, minute: 0 },
  { hour: 21, minute: 0 },
  { hour: 21, minute: 30 },
  { hour: 22, minute: 0 },
];

export default function RemindersScreen() {
  const { t, language } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const { world } = useWorld();
  const { reminders, setReminders, loaded } = useSettings();
  const [denied, setDenied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState<string | null>(null);
  const requesting = useRef(false);
  const time = draft ?? formatHour(reminders.hour, reminders.minute);
  const invalid = draft !== null && !parseTimeEntry(draft);
  const allDays = !reminders.days.length || reminders.days.length === WEEKDAYS.length;
  const title = t('reminders.notification.title');
  const body = t('reminders.notification.body');

  const days = useMemo(() => WEEKDAYS.map((day) => {
    // January 1st, 2024 was Monday. Keep dates local to avoid a UTC day shift.
    const date = new Date(2024, 0, day, 12);
    return {
      day,
      short: date.toLocaleDateString(language, { weekday: 'short' }),
      full: date.toLocaleDateString(language, { weekday: 'long' }),
    };
  }), [language]);

  // Do not cancel a saved schedule while settings are still being restored.
  // The service serialises writes. Only the latest result owns the notice.
  useEffect(() => {
    if (!loaded) return;
    let current = true;
    syncReminders(reminders, { title, body }).then(
      () => { if (current) setFailed(false); },
      () => { if (current) setFailed(true); }
    );
    return () => { current = false; };
  }, [body, loaded, reminders, retry, title]);

  const enable = async () => {
    if (requesting.current) return;
    requesting.current = true;
    try {
      if (!reminders.enabled) {
        const granted = await requestPermission().catch(() => false);
        setDenied(!granted);
        if (!granted) return;
      }
      setDraft(null);
      await setReminders({ enabled: !reminders.enabled });
    } finally {
      requesting.current = false;
    }
  };

  const setTime = (value: { hour: number; minute: number }) => {
    setDraft(null);
    void setReminders(value);
  };

  const next = nextOccurrence(reminders, new Date());

  return (
    <WorldPage edges={['top']}>
      <BackLink label={t('common.back')} className="px-gutter pt-2" />
      <ScrollView
        testID={TID.Screen.OnboardingReminder}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="px-gutter pb-16 pt-2 gap-4"
        showsVerticalScrollIndicator={false}>
        <Text variant="h1" accessibilityRole="header">{t('reminders.title')}</Text>
        {loaded ? (
          <SelectableCard
            testID={TID.Option.ReminderEnable}
            label={t('reminders.enable')}
            selected={reminders.enabled}
            onPress={enable}
          />
        ) : null}

        {denied ? (
          <View className="gap-2">
            <Text variant="bodySm">{t('reminders.denied')}</Text>
            <Button variant="secondary" label={t('reminders.settings')}
              onPress={() => void Linking.openSettings().catch(() => {})} />
          </View>
        ) : null}
        {failed ? (
          <View className="gap-2">
            <Text accessibilityRole="alert" variant="bodySm">{t('reminders.failed')}</Text>
            <Button variant="secondary" label={t('library.persistence.retry')}
              onPress={() => setRetry((value) => value + 1)} />
          </View>
        ) : null}

        {reminders.enabled ? (
          <>
            <ReminderOrbitalClock
              error={invalid ? t('onboarding.reminder.time.error') : undefined}
              onChangeTime={(raw) => {
                const formatted = formatTimeEntry(raw);
                const parsed = parseTimeEntry(formatted);
                if (parsed) setTime(parsed);
                else setDraft(formatted);
              }}
              onStepTime={(minutes) => setTime(shiftTime(reminders.hour, reminders.minute, minutes))}
              time={time}
              timeHint={t('onboarding.reminder.time.hint')}
              timeLabel={t('onboarding.reminder.at')}
            />
            <ArtworkGlassPanel appearance={world.appearance}>
              <View className="gap-4 p-3">
                <View className="flex-row flex-wrap justify-center gap-2">
                  {SLOTS.map((slot) => (
                    <Chip
                      compact
                      key={formatHour(slot.hour, slot.minute)}
                      label={formatHour(slot.hour, slot.minute)}
                      selected={!invalid && slot.hour === reminders.hour && slot.minute === reminders.minute}
                      onPress={() => setTime(slot)}
                    />
                  ))}
                </View>

                <View className="flex-row flex-wrap items-center justify-between gap-2">
                  <Text variant="overline">{t('reminders.days')}</Text>
                  <Chip
                    testID="reminder.every"
                    label={t('reminders.days.every')}
                    selected={allDays}
                    onPress={() => setReminders({ days: [...WEEKDAYS] })}
                  />
                </View>
                <View
                  className="w-full flex-row flex-wrap justify-center gap-2 self-center"
                  style={{ maxWidth: 228 * fontScale }}>
                  {days.map(({ day, short, full }) => (
                    <Chip
                      compact
                      key={day}
                      testID={`reminder.day.${day}`}
                      label={short}
                      accessibilityLabel={full}
                      selected={allDays || reminders.days.includes(day)}
                      onPress={() => {
                        const schedule = toggleReminderDay(reminders, day);
                        if (!schedule.enabled) setDraft(null);
                        void setReminders(schedule);
                      }}
                    />
                  ))}
                </View>
                {next && !invalid && !failed ? (
                  <Text variant="bodySm" testID="reminder.next" accessibilityLiveRegion="polite">
                    {t('reminders.next', {
                      when: `${next.toLocaleDateString(language, { weekday: 'long', month: 'short', day: 'numeric' })} · ${formatHour(next.getHours(), next.getMinutes())}`,
                    })}
                  </Text>
                ) : null}
              </View>
            </ArtworkGlassPanel>
          </>
        ) : null}
      </ScrollView>
    </WorldPage>
  );
}
