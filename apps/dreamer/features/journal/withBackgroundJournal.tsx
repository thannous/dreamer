import { useIsFocused } from 'expo-router';
import React from 'react';

import { BackgroundDreams } from '@/apps/dreamer/features/journal/DreamsContext';

/**
 * A visited tab stays mounted. Hidden, one that computes on the whole journal no longer holds
 * up a write made elsewhere: it follows just after. It does not wait for its return, which
 * would then pay for it, with a picture still to resolve and figures still counting.
 */
export function withBackgroundJournal<P extends object>(Screen: React.ComponentType<P>) {
  function TabScreen(props: P) {
    const focused = useIsFocused();
    return <BackgroundDreams hidden={!focused}><Screen {...props} /></BackgroundDreams>;
  }
  TabScreen.displayName = `withBackgroundJournal(${Screen.displayName ?? Screen.name ?? 'Screen'})`;
  return TabScreen;
}
