import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, type ViewInstance } from 'react-native';

import { shareViewImage } from '@/apps/dreamer/features/journal/share/shareViewImage';
import { whileHeld } from '@/shared/platform/attempt';

import { POSTER_HEIGHT, POSTER_SCALE, POSTER_WIDTH } from './TrendsSkyPoster';

type Translate = (key: string, params?: Record<string, string | number>) => string;

/**
 * Shares the sky's poster as a dream's card is shared: the poster is drawn off screen only
 * while a share asks for it, captured once drawn, and handed to the system's share sheet.
 * A failure is told as a dream's share failure is; leaving the screen meanwhile drops it.
 * On a phone only, like every share card of the app: the web has no capture of a view.
 */
export function useSkyShare(t: Translate) {
  const posterRef = useRef<ViewInstance>(null);
  const [request, setRequest] = useState(0);
  const [sharing, setSharing] = useState(false);
  const inFlight = useRef(false);
  const pending = useRef<((drawn: boolean) => void) | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.(false);
      pending.current = null;
    };
  }, []);

  const onPosterReady = useCallback(() => {
    pending.current?.(true);
    pending.current = null;
  }, []);

  const share = useCallback(async () => {
    if (inFlight.current) return;
    setSharing(true);
    await whileHeld(inFlight, async () => {
      const drawn = await new Promise<boolean>((resolve) => {
        pending.current = resolve;
        setRequest((current) => current + 1);
      });
      if (!drawn || !mounted.current) return;
      if (!posterRef.current) throw new Error('Sky poster is not mounted');
      await shareViewImage(posterRef.current, {
        width: POSTER_WIDTH * POSTER_SCALE,
        height: POSTER_HEIGHT * POSTER_SCALE,
        format: 'png',
        dialogTitle: t('trends.sky.poster.title'),
      });
    }, {
      catch: (error) => {
        if (!mounted.current) return;
        console.error('Share failed:', error);
        Alert.alert(t('common.error_title'), t('trends.sky.share.error'));
      },
      finally: () => {
        pending.current = null;
        if (mounted.current) {
          setRequest(0);
          setSharing(false);
        }
      },
    });
  }, [t]);

  return {
    posterRef,
    /** The poster to draw off screen, keyed by its request; 0 while none is asked for. */
    request,
    onPosterReady,
    share,
    sharing,
  };
}
