import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

/**
 * Keeps the screen on while `active`, for the exercises and spoken guidance that a
 * locked phone would stop. Pass a condition that ends by itself: a screen left
 * on by a failed step would stay lit all night.
 */
export function useKeepScreenAwake(active: boolean, tag: string): void {
  useEffect(() => {
    if (!active) return;
    // Best effort: without it the phone may lock, which only pauses the activity.
    void activateKeepAwakeAsync(tag).catch(() => undefined);
    return () => {
      void Promise.resolve(deactivateKeepAwake(tag)).catch(() => undefined);
    };
  }, [active, tag]);
}
