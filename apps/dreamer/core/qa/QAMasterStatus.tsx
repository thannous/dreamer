import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { AppState, Text } from 'react-native';

import { useTranslation } from '@/shared/i18n/useTranslation';
import { checkMaster, type Comparison } from '@/shared/network/qaMetro';

export function QAMasterStatus({ revision }: { revision: string }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Comparison | 'loading' | 'unknown'>('loading');

  useFocusEffect(useCallback(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    let active: AbortController | undefined;

    async function refresh() {
      const request = new AbortController();
      active = request;
      const timeout = setTimeout(() => request.abort(), 12000);
      const result = await checkMaster(revision, request.signal).catch(() => 'unknown' as const);
      clearTimeout(timeout);
      if (active === request) setStatus(result);
    }

    function stop() {
      clearInterval(interval);
      active?.abort();
      active = undefined;
    }

    function onState(state: string) {
      stop();
      setStatus('loading');
      if (state === 'active') {
        void refresh();
        interval = setInterval(refresh, 60000);
      }
    }

    onState(AppState.currentState ?? 'active');
    const subscription = AppState.addEventListener('change', onState);
    return () => {
      subscription.remove();
      stop();
    };
  }, [revision]));

  let label: string;
  if (status === 'loading') label = t('settings.qaMaster.checking');
  else if (status === 'unknown') label = t('settings.qaMaster.unknown');
  else if (status.behind > 0) {
    label = t(status.behind === 1 ? 'settings.qaMaster.oneBehind' : 'settings.qaMaster.behind', { count: status.behind });
  } else {
    label = t(status.ahead ? 'settings.qaMaster.ahead' : 'settings.qaMaster.current', { count: status.ahead });
  }

  return (
    <Text
      testID="qa.master.status"
      accessibilityLiveRegion="polite"
      className={typeof status === 'object' && status.behind > 0
        ? 'text-center font-sans-medium text-caption text-champagne-on'
        : 'text-center font-sans text-caption text-ivory-muted'}
    >
      {label}
    </Text>
  );
}
