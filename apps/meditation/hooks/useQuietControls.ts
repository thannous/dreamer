import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Time to find a button again after the last touch, without waiting for the screen to clear. */
export const QUIET_AFTER_MS = 5000;

/**
 * Lets the controls of a practice leave once nobody touches them.
 *
 * `allowed` is false whenever they must stay: paused, editing, or with a screen
 * reader. Every touch calls `wake`, which brings them back and starts the wait again.
 */
export function useQuietControls(allowed: boolean) {
  const [touch, setTouch] = useState(0);
  const [quietSince, setQuietSince] = useState(-1);
  const wake = useCallback(() => setTouch((count) => count + 1), []);

  // Whoever unlocks the phone in the middle of a practice is looking for the controls.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') wake(); });
    return () => listener.remove();
  }, [wake]);

  useEffect(() => {
    if (!allowed) return;
    const timer = setTimeout(() => setQuietSince(touch), QUIET_AFTER_MS);
    return () => {
      clearTimeout(timer);
      // Playing again from the headphones starts a new wait, not an empty screen.
      setQuietSince(-1);
    };
  }, [allowed, touch]);

  return { quiet: allowed && quietSince === touch, wake };
}
