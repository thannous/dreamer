import { Redirect } from 'expo-router';
import { Platform } from 'react-native';

import { SleepSoundsScreen } from '@/apps/dreamer/features/sleep-sounds/SleepSoundsScreen';
import { isSleepSoundsAvailable } from '@/apps/dreamer/features/sleep-sounds/feature';

export default function SleepSoundsRoute() {
  if (!isSleepSoundsAvailable(Platform.OS)) {
    return <Redirect href="/" />;
  }

  return <SleepSoundsScreen />;
}
