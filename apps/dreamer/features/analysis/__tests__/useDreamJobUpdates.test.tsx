/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react';

import { useDreamJobUpdates } from '../useDreamJobUpdates';

const mockChannel = jest.fn();
const mockRemove = jest.fn();
jest.mock('@/shared/network/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    channel: (...args: unknown[]) => mockChannel(...args),
    removeChannel: (...args: unknown[]) => mockRemove(...args),
  },
}));

function fakeChannel() {
  let event!: (data: { payload: unknown }) => void;
  let change!: (status: string) => void;
  const subscribe = jest.fn((listener: typeof change) => { change = listener; });
  return {
    on: jest.fn((_type, _filter, listener: typeof event) => {
      event = listener;
      return { subscribe };
    }),
    emit: (payload: unknown) => event({ payload }),
    status: (state: string) => change(state),
  };
}

beforeEach(() => {
  mockChannel.mockReset();
  mockRemove.mockReset().mockResolvedValue('ok');
});

it('opens one private channel only while watching, drops invalid events and ignores late replies after a switch', async () => {
  const first = fakeChannel();
  const second = fakeChannel();
  mockChannel.mockReturnValueOnce(first).mockReturnValueOnce(second);
  const { result, rerender, unmount } = renderHook(
    ({ user, watching }) => useDreamJobUpdates(user, watching),
    { initialProps: { user: 'one', watching: false } },
  );
  const listen = jest.fn();
  const unsubscribe = result.current.subscribe(listen);
  await act(async () => { rerender({ user: '', watching: true }); });
  expect(mockChannel).not.toHaveBeenCalled();
  await act(async () => { rerender({ user: 'one', watching: true }); });
  expect(mockChannel).toHaveBeenCalledWith('dream-jobs:one', { config: { private: true } });
  expect(first.on).toHaveBeenCalledWith('broadcast', { event: 'job_finished' }, expect.any(Function));
  first.status('SUBSCRIBED');
  expect(result.current.hasLiveUpdates()).toBe(true);
  const event = { dreamId: 101, requestId: 'request', jobType: 'analyze_dream' };
  first.emit({ ...event, dreamId: '101' });
  first.emit({ ...event, jobType: 'other' });
  first.emit(event);
  expect(listen).toHaveBeenCalledTimes(1);
  expect(listen).toHaveBeenCalledWith(event);
  first.status('CHANNEL_ERROR');
  expect(result.current.hasLiveUpdates()).toBe(false);
  await act(async () => { rerender({ user: 'two', watching: true }); });
  expect(mockRemove).toHaveBeenCalledWith(first);
  expect(mockChannel).toHaveBeenLastCalledWith('dream-jobs:two', { config: { private: true } });
  first.status('SUBSCRIBED');
  first.emit(event);
  expect(result.current.hasLiveUpdates()).toBe(false);
  expect(listen).toHaveBeenCalledTimes(1);
  second.status('SUBSCRIBED');
  unsubscribe();
  second.emit(event);
  expect(listen).toHaveBeenCalledTimes(1);
  rerender({ user: 'two', watching: false });
  expect(mockRemove).toHaveBeenLastCalledWith(second);
  expect(result.current.hasLiveUpdates()).toBe(false);
  unmount();
  expect(mockChannel).toHaveBeenCalledTimes(2);
});

it('keeps status polling available if the channel is unavailable', async () => {
  mockChannel.mockImplementation(() => { throw new Error('offline'); });
  const { result, unmount } = renderHook(() => useDreamJobUpdates('one', true));
  await act(async () => {});
  expect(mockChannel).toHaveBeenCalledTimes(1);
  expect(result.current.hasLiveUpdates()).toBe(false);
  unmount();
});
