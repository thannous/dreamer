import React, { useEffect, useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';

import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useAuthReturnIntent } from '@/shared/auth/useAuthReturnIntent';

type AuthCallbackScreenProps = {
  /** Where the app goes once the callback has landed. */
  destination: Href;
  /** What the app draws behind the spinner. */
  background: React.ReactNode;
  /**
   * Leave the navigation to the app's root while a requested return is pending or still
   * being restored (Dreamer's root resumes it after auth and onboarding have settled).
   */
  deferToReturnIntent: boolean;
};

const AuthCallbackScreen: React.FC<AuthCallbackScreenProps> = ({ destination, background, deferToReturnIntent }) => {
  const { colors, mode } = useTheme();
  const { intent, ready } = useAuthReturnIntent();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);

  useEffect(() => {
    // The root owns this return after auth and onboarding have settled. Do not
    // race it with the callback screen's own navigation.
    if (deferToReturnIntent && (!ready || intent)) return;
    router.replace(destination);
  }, [deferToReturnIntent, destination, intent, ready]);

  return (
    <View style={[styles.container, { backgroundColor: noctalia.screen.background }]}>
      {background}
      <ActivityIndicator color={noctalia.accent.text} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
});

export default AuthCallbackScreen;
