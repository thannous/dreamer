import React from 'react';
import { render } from '@testing-library/react-native-legacy';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { Toast } from '@/apps/dreamer/core/ui/Toast';

// The shared stub builds a new shared value on every render; the real hook returns the
// same one for the component's life, which is what the effect's dependencies rely on.
jest.mock('react-native-reanimated', () => {
  const React = jest.requireActual('react') as typeof import('react');
  const stub = jest.requireActual('react-native-reanimated') as Record<string, unknown>;
  return {
    __esModule: true,
    ...stub,
    useSharedValue: <T,>(initial: T) => {
      const ref = React.useRef<{ value: T; get: () => T; set: (next: T) => void } | null>(null);
      if (!ref.current) {
        const shared = {
          value: initial,
          get: () => shared.value,
          set: (next: T) => {
            shared.value = next;
          },
        };
        ref.current = shared;
      }
      return ref.current;
    },
  };
});

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'light' }),
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    status: {
      success: { background: '#0f0', border: '#0f0', text: '#000' },
      danger: { background: '#f00', border: '#f00', text: '#000' },
    },
    surface: { raised: '#fff', border: '#ccc' },
    text: { primary: '#000' },
  }),
}));

/** The reading time of a five-letter message (`readableToastDuration`). */
const SAVED_DURATION = 2200;

describe('Toast', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps one hide timer when its screen re-renders with a new inline onHide', () => {
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    const hideTimers = () =>
      (setTimeoutSpy.mock.calls as unknown[][]).filter((call) => call[1] === SAVED_DURATION).length;

    const { rerender } = render(<Toast message="Saved" onHide={() => {}} />);
    expect(hideTimers()).toBe(1);

    rerender(<Toast message="Saved" onHide={() => {}} />);
    rerender(<Toast message="Saved" onHide={() => {}} />);
    expect(hideTimers()).toBe(1);
  });

  it('calls the latest onHide once the toast has left', () => {
    const first = jest.fn();
    const latest = jest.fn();
    const { rerender } = render(<Toast message="Saved" onHide={first} />);
    rerender(<Toast message="Saved" onHide={latest} />);

    jest.advanceTimersByTime(SAVED_DURATION);

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });
});
