/* @jest-environment jsdom */
import { renderHook } from '@testing-library/react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

import { useKeepScreenAwake } from '@/apps/lucid/core/hooks/useKeepScreenAwake';

jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
  deactivateKeepAwake: jest.fn(() => Promise.resolve()),
}));

describe('useKeepScreenAwake', () => {
  beforeEach(() => jest.clearAllMocks());

  it('keeps the screen on only while active, and releases it on pause and on leaving', () => {
    const view = renderHook(({ active }) => useKeepScreenAwake(active, 'exercise'), {
      initialProps: { active: false },
    });
    expect(activateKeepAwakeAsync).not.toHaveBeenCalled();

    view.rerender({ active: true });
    view.rerender({ active: true });
    expect(activateKeepAwakeAsync).toHaveBeenCalledTimes(1);
    expect(deactivateKeepAwake).not.toHaveBeenCalled();

    view.rerender({ active: false });
    expect(deactivateKeepAwake).toHaveBeenCalledTimes(1);

    view.rerender({ active: true });
    view.unmount();
    expect(deactivateKeepAwake).toHaveBeenCalledTimes(2);
    expect(deactivateKeepAwake).toHaveBeenLastCalledWith('exercise');
  });

  it('lets the activity run when the phone refuses to stay awake', async () => {
    jest.mocked(activateKeepAwakeAsync).mockRejectedValueOnce(new Error('no activity'));
    jest.mocked(deactivateKeepAwake).mockRejectedValueOnce(new Error('unknown tag'));
    const view = renderHook(() => useKeepScreenAwake(true, 'exercise'));
    await Promise.resolve();
    expect(() => view.unmount()).not.toThrow();
    await Promise.resolve();
  });
});
