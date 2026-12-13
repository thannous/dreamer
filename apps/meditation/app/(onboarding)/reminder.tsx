import { Redirect } from 'expo-router';
import React from 'react';

import { useOnboarding } from '@/context/OnboardingContext';

/** Preserve saved links from the former four-step onboarding. */
export default function LegacyReminderStep() {
  const { state } = useOnboarding();
  return <Redirect href={state.completed ? '/settings/reminders' : state.goals.length ? '/intention' : '/goals'} />;
}
