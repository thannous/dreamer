import { useCallback, useEffect, useReducer, useRef } from 'react';
import { AppState } from 'react-native';

export const CUE_MS = 6000;
const CUES = 4;
const DURATION_MS = CUES * CUE_MS;

type Clock = { offsetMs: number; origin: number | null };
type Action =
  | { type: 'toggle' | 'pause'; now: number }
  | { type: 'seek'; cue: number; now: number }
  | { type: 'tick'; origin: number; elapsed: number };

function advance(clock: Clock, action: Action): Clock {
  const { offsetMs, origin } = clock;
  if (action.type === 'tick') {
    if (origin !== action.origin) return clock;
    return { offsetMs: action.elapsed, origin: action.elapsed === DURATION_MS ? null : origin };
  }
  if (action.type === 'seek') {
    const start = Math.max(0, Math.min(CUES - 1, Math.trunc(action.cue))) * CUE_MS;
    return { offsetMs: start, origin: origin === null ? null : action.now - start };
  }
  if (origin !== null) return { offsetMs: Math.min(DURATION_MS, Math.max(offsetMs, action.now - origin)), origin: null };
  if (action.type === 'pause') return clock;
  const start = offsetMs === DURATION_MS ? 0 : offsetMs;
  return { offsetMs: start, origin: action.now - start };
}

/** The renderer interpolates between cues. React only needs the playback transitions. */
export function useFilmPlayback(ready: boolean, reduced: boolean) {
  const [{ offsetMs, origin }, dispatch] = useReducer(advance, { offsetMs: 0, origin: null });
  const autoplay = useRef(true);
  const cue = Math.min(CUES - 1, Math.floor(offsetMs / CUE_MS));

  const pause = useCallback(() => {
    autoplay.current = false;
    dispatch({ type: 'pause', now: performance.now() });
  }, []);

  const toggle = useCallback(() => {
    if (!ready || AppState.currentState !== 'active') return;
    autoplay.current = false;
    dispatch({ type: 'toggle', now: performance.now() });
  }, [ready]);

  const seek = useCallback((target: number) => {
    if (!Number.isFinite(target)) return;
    autoplay.current = false;
    dispatch({ type: 'seek', cue: target, now: performance.now() });
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') pause();
    });
    return () => subscription.remove();
  }, [pause]);

  useEffect(() => {
    if (ready && autoplay.current) {
      autoplay.current = false;
      if (!reduced) toggle();
    } else if (!autoplay.current && (!ready || reduced)) {
      pause();
    }
  }, [ready, reduced, pause, toggle]);

  useEffect(() => {
    if (origin === null) return;
    // Anchor every deadline to the same monotonic clock, even after a late JS callback.
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let at = (cue + 1) * CUE_MS; at <= DURATION_MS; at += CUE_MS) {
      timers.push(setTimeout(() => {
        const elapsed = Math.min(DURATION_MS, Math.max(at, performance.now() - origin));
        dispatch({ type: 'tick', origin, elapsed });
      }, Math.ceil(origin + at - performance.now())));
    }
    return () => timers.forEach(timer => clearTimeout(timer));
  }, [origin, cue]);

  return { playing: origin !== null, ended: offsetMs === DURATION_MS, cue, offsetMs, toggle, seek, pause };
}
