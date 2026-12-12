import {
  getAnalysisJobPollDelay,
  MAX_ANALYSIS_JOB_POLL_ATTEMPTS,
  waitForAnalysisResult,
} from '../jobPolling';
import type { DreamJobUpdate } from '../useDreamJobUpdates';

describe('analysis job polling', () => {
  it('backs off and caps the polling delay', () => {
    expect([0, 1, 2, 3, 4, 5, 99].map(getAnalysisJobPollDelay)).toEqual([
      1000,
      2000,
      4000,
      8000,
      12000,
      15000,
      15000,
    ]);
    expect(MAX_ANALYSIS_JOB_POLL_ATTEMPTS).toBeGreaterThan(5);
  });

  it('normalizes invalid attempts', () => {
    expect(getAnalysisJobPollDelay(-1)).toBe(1000);
    expect(getAnalysisJobPollDelay(Number.NaN)).toBe(1000);
  });
});

describe('foreground analysis completion', () => {
  const event: DreamJobUpdate = { dreamId: 31, requestId: 'mine', jobType: 'analyze_dream' };
  let emit: (update: DreamJobUpdate) => void;
  const stop = jest.fn();
  const watch = {
    remoteId: 31, requestId: 'mine', isCurrent: () => true, hasLiveUpdates: () => true,
    subscribe(listener: (update: DreamJobUpdate) => void) { emit = listener; return stop; },
  };
  const pending = { status: 'running' as const };
  const completed = { status: 'succeeded' as const };

  beforeEach(() => {
    jest.useFakeTimers();
    stop.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it('coalesces completion messages received during a read and immediately asks for the authoritative result', async () => {
    const read = jest.fn().mockImplementationOnce(async () => {
      emit(event);
      emit(event);
      return pending;
    }).mockResolvedValue(completed);
    const result = waitForAnalysisResult({ ...watch, read });
    await jest.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(2);
    await expect(result).resolves.toBe(completed);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('sleeps through unrelated updates, wakes on a match and releases the timer', async () => {
    const read = jest.fn().mockResolvedValueOnce(pending).mockResolvedValue(completed);
    const result = waitForAnalysisResult({ ...watch, read });
    await jest.advanceTimersByTimeAsync(2000);
    emit({ ...event, jobType: 'generate_image' });
    emit({ ...event, requestId: 'other' });
    emit({ ...event, dreamId: 30 });
    await jest.advanceTimersByTimeAsync(100);
    expect(read).toHaveBeenCalledTimes(1);
    emit(event);
    await expect(result).resolves.toBe(completed);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it.each([[true, 8000], [false, 1000]] as const)('uses the bounded fallback when connected=%s', async (live, delay) => {
    const read = jest.fn().mockResolvedValueOnce(pending).mockResolvedValue(completed);
    const result = waitForAnalysisResult({ ...watch, read, hasLiveUpdates: () => live });
    await jest.advanceTimersByTimeAsync(delay - 1);
    expect(read).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe(completed);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('stops polling an invalidated account even if an old notification wakes it', async () => {
    let active = true;
    const read = jest.fn().mockResolvedValue(pending);
    const result = waitForAnalysisResult({ ...watch, read, isCurrent: () => active });
    await jest.advanceTimersByTimeAsync(100);
    active = false;
    emit(event);
    await expect(result).resolves.toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('unsubscribes on failure and caps attempts on a silent channel', async () => {
    await expect(waitForAnalysisResult({ ...watch, read: async () => { throw new Error('offline'); } }))
      .rejects.toThrow('offline');
    const read = jest.fn().mockResolvedValue(pending);
    const result = waitForAnalysisResult({ ...watch, read });
    await jest.runAllTimersAsync();
    await expect(result).resolves.toBeNull();
    expect(read).toHaveBeenCalledTimes(MAX_ANALYSIS_JOB_POLL_ATTEMPTS);
    expect(stop).toHaveBeenCalledTimes(2);
  });
});
