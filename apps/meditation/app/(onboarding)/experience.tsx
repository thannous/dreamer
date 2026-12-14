import { Redirect } from 'expo-router';
import React from 'react';

import { useOnboarding } from '@/context/OnboardingContext';

/** Preserve saved links from the former four-step onboarding. */
export default function LegacyExperienceStep() {
  const { state } = useOnboarding();
  return <Redirect href={state.completed ? '/(drawer)/(tabs)' : state.goals.length ? '/intention' : '/goals'} />;
}
