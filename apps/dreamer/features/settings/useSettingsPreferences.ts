import { useCallback, useContext, useMemo, useRef, useState } from 'react';
import { useLanguage } from '@/shared/i18n/LanguageContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useJournalLayoutPreference } from '@/apps/dreamer/features/journal/useJournalLayoutPreference';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { attempt } from '@/shared/platform/attempt';
import { updateLanguagePreference } from '@/apps/dreamer/features/settings/languagePreference';
import { TID } from '@/shared/platform/testIDs';
import type { JournalLayoutPreference } from '@/apps/dreamer/core/types';
import type { LanguagePreference } from '@/shared/i18n/types';
import type { ThemePreference } from '@/shared/design/types';
import { OfflineModelCheckContext } from '@/apps/dreamer/core/speech/OfflineModelCheckContext';
import { ensureOfflineSttModel } from '@/apps/dreamer/core/speech/nativeRecognition';

export type SettingsPreferenceOption<T extends string> = {
  value: T;
  label: string;
  description: string;
  current: boolean;
  testID?: string;
};

export type SettingsPreferenceController<T extends string> = {
  title: string;
  description: string;
  value: T;
  currentLabel: string;
  options: SettingsPreferenceOption<T>[];
  loading: boolean;
  saving: boolean;
  /** The language whose optional speech model check has finished. */
  offlineModelCheckedFor?: T;
  error: boolean;
  set: (value: T) => Promise<void>;
  select: (value: T) => Promise<void>;
};

const THEME_VALUES: ThemePreference[] = ['dynamic', 'auto', 'light', 'dark'];
const LANGUAGE_VALUES: LanguagePreference[] = ['auto', 'en', 'fr', 'es', 'de', 'it', 'pt'];
const JOURNAL_LAYOUT_VALUES: JournalLayoutPreference[] = ['cards', 'compact'];

export function useThemeSettingsPreference(): SettingsPreferenceController<ThemePreference> {
  const { loaded, preference, setPreference, systemMode } = useTheme();
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const options = useMemo(
    () => THEME_VALUES.map((value) => ({
      value,
      label: t(`settings.theme.option.${value}.label`),
      description: value === 'auto' && systemMode !== null
        ? `${t('settings.theme.option.auto.description')}\n${t('settings.theme.option.auto.system_hint', {
            theme: t(`settings.theme.option.${systemMode}.label`),
          })}`
        : t(`settings.theme.option.${value}.description`),
      current: preference === value,
    })),
    [preference, systemMode, t],
  );

  const select = useCallback(async (value: ThemePreference) => {
    setSaving(true);
    setError(false);
    await attempt(() => setPreference(value), {
      catch: (cause) => {
        setError(true);
        if (__DEV__) {
          console.error('Failed to update theme preference:', cause);
        }
      },
      finally: () => { setSaving(false); },
    });
  }, [setPreference]);

  return {
    title: t('settings.theme.title'),
    description: t('settings.theme.description'),
    value: preference,
    currentLabel: options.find((option) => option.current)?.label ?? '',
    options,
    loading: !loaded,
    saving,
    error,
    set: select,
    select,
  };
}

export function useLanguageSettingsPreference(): SettingsPreferenceController<LanguagePreference> {
  const { loaded, preference, setPreference, systemLanguage } = useLanguage();
  const checkOfflineModel = useContext(OfflineModelCheckContext);
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [offlineModelCheckedFor, setOfflineModelCheckedFor] = useState<LanguagePreference>();
  const offlineModelCheck = useRef(0);
  const [error, setError] = useState(false);

  const options = useMemo(
    () => LANGUAGE_VALUES.map((value) => ({
      value,
      label: t(`settings.language.option.${value}.label`),
      description: value === 'auto'
        ? `${t('settings.language.option.auto.description')}\n${t(
            'settings.language.option.auto.system_hint',
            { language: t(`settings.language.option.${systemLanguage}.label`) },
          )}`
        : t(`settings.language.option.${value}.description`),
      current: preference === value,
    })),
    [preference, systemLanguage, t],
  );

  const select = useCallback(async (value: LanguagePreference) => {
    const check = ++offlineModelCheck.current;
    setOfflineModelCheckedFor(undefined);
    setSaving(true);
    setError(false);
    await attempt(async () => {
      await updateLanguagePreference({
        preference: value,
        systemLanguage,
        setPreference,
        ensureOfflineModel: checkOfflineModel ?? ensureOfflineSttModel,
        onOfflineModelPendingChange: (pending) => {
          if (!pending && offlineModelCheck.current === check) setOfflineModelCheckedFor(value);
        },
      });
    }, {
      catch: (cause) => {
        setError(true);
        if (__DEV__) {
          console.error('Failed to update language preference:', cause);
        }
      },
      finally: () => { setSaving(false); },
    });
  }, [checkOfflineModel, setPreference, systemLanguage]);

  return {
    title: t('settings.language.title'),
    description: t('settings.language.description'),
    value: preference,
    currentLabel: options.find((option) => option.current)?.label ?? '',
    options,
    loading: !loaded,
    saving,
    offlineModelCheckedFor,
    error,
    set: select,
    select,
  };
}

export function useJournalLayoutSettingsPreference(): SettingsPreferenceController<JournalLayoutPreference> {
  const { loaded, preference, setPreference } = useJournalLayoutPreference();
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const options = useMemo(
    () => JOURNAL_LAYOUT_VALUES.map((value) => ({
      value,
      label: t(`settings.journal_layout.option.${value}.label`),
      description: t(`settings.journal_layout.option.${value}.description`),
      current: preference === value,
      testID: value === 'cards'
        ? TID.Button.JournalLayoutCards
        : TID.Button.JournalLayoutCompact,
    })),
    [preference, t],
  );

  const select = useCallback(async (value: JournalLayoutPreference) => {
    setSaving(true);
    setError(false);
    await attempt(() => setPreference(value), {
      catch: (cause) => {
        setError(true);
        if (__DEV__) {
          console.error('Failed to update journal layout preference:', cause);
        }
      },
      finally: () => { setSaving(false); },
    });
  }, [setPreference]);

  return {
    title: t('settings.journal_layout.title'),
    description: t('settings.journal_layout.description'),
    value: preference,
    currentLabel: options.find((option) => option.current)?.label ?? '',
    options,
    loading: !loaded,
    saving,
    error,
    set: select,
    select,
  };
}

export function useSettingsPreferences() {
  const theme = useThemeSettingsPreference();
  const language = useLanguageSettingsPreference();
  const journalLayout = useJournalLayoutSettingsPreference();

  return { theme, language, journalLayout };
}

export default useSettingsPreferences;
