import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Whether a screen reader is running: it reads at its own pace, so nothing turns by itself.
 * A browser cannot tell, and react-native-web answers yes to every visitor; that answer is
 * unknown, not a screen reader, so on the web this stays false.
 */
export function useScreenReaderEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (live) setEnabled(on); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setEnabled);
    return () => { live = false; subscription.remove(); };
  }, []);
  return enabled;
}
