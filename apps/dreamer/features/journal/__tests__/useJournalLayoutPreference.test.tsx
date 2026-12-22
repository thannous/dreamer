/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockTrackProductEvent = jest.fn();
const mockGetJournalLayoutPreference = jest.fn();
const mockSaveJournalLayoutPreference = jest.fn();

jest.mock('expo-router', () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(callback, [callback]);
  },
}));

jest.mock('@/shared/analytics/analytics', () => ({
  trackProductEvent: (...args: unknown[]) => mockTrackProductEvent(...args),
}));

jest.mock('@/apps/dreamer/core/preferences', () => ({
  getJournalLayoutPreference: () => mockGetJournalLayoutPreference(),
  saveJournalLayoutPreference: (preference: unknown) => mockSaveJournalLayoutPreference(preference),
}));

const { preloadJournalLayoutPreference, resetJournalLayoutPreferenceForTests, useJournalLayoutPreference } = require('../useJournalLayoutPreference');

describe('useJournalLayoutPreference', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetJournalLayoutPreferenceForTests();
    mockGetJournalLayoutPreference.mockResolvedValue('cards');
    mockSaveJournalLayoutPreference.mockResolvedValue(undefined);
  });

  it('emits a layout-change event only after a successful persist of a new value', async () => {
    const { result } = renderHook(() => useJournalLayoutPreference());

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.preference).toBe('cards');

    await act(async () => {
      await result.current.setPreference('compact');
    });

    expect(mockSaveJournalLayoutPreference).toHaveBeenCalledWith('compact');
    expect(result.current.preference).toBe('compact');
    expect(mockTrackProductEvent).toHaveBeenCalledTimes(1);
    expect(mockTrackProductEvent).toHaveBeenCalledWith('journal_layout_preference_changed', {
      from: 'cards',
      to: 'compact',
      source: 'settings',
    });

    await act(async () => {
      await result.current.setPreference('compact');
    });

    expect(mockSaveJournalLayoutPreference).toHaveBeenCalledTimes(2);
    expect(mockTrackProductEvent).toHaveBeenCalledTimes(1);
  });

  it('does not emit analytics when the restored layout is saved again', async () => {
    mockGetJournalLayoutPreference.mockResolvedValue('compact');
    const { result } = renderHook(() => useJournalLayoutPreference());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => { await result.current.setPreference('compact'); });
    expect(result.current.preference).toBe('compact');
    expect(mockSaveJournalLayoutPreference).toHaveBeenCalledWith('compact');
    expect(mockTrackProductEvent).not.toHaveBeenCalled();
  });

  it('gives a preloaded layout to the first render, and keeps a newer choice over a late read', async () => {
    mockGetJournalLayoutPreference.mockResolvedValue('compact');
    await preloadJournalLayoutPreference();
    const frames: unknown[] = [];
    const { result } = renderHook(() => {
      const layout = useJournalLayoutPreference();
      frames.push([layout.preference, layout.loaded]);
      return layout;
    });
    expect(frames[0]).toEqual(['compact', true]);
    await act(async () => { await result.current.setPreference('cards'); });
    await preloadJournalLayoutPreference();
    expect(renderHook(() => useJournalLayoutPreference()).result.current.preference).toBe('cards');
  });

  // The quick-settings drawer opens over the journal without blurring it: the journal's own
  // instance must take the drawer's choice, not wait for its next focus.
  it('hands a saved layout to every mounted instance, and to later mounts', async () => {
    const journal = renderHook(() => useJournalLayoutPreference());
    const drawer = renderHook(() => useJournalLayoutPreference());
    await waitFor(() => expect(journal.result.current.loaded).toBe(true));
    await waitFor(() => expect(drawer.result.current.loaded).toBe(true));

    await act(async () => { await drawer.result.current.setPreference('compact'); });

    expect(journal.result.current.preference).toBe('compact');
    mockGetJournalLayoutPreference.mockImplementation(() => new Promise(() => {}));
    const later = renderHook(() => useJournalLayoutPreference());
    expect(later.result.current.preference).toBe('compact');
    expect(later.result.current.loaded).toBe(true);
  });

  it('keeps other instances unchanged when persistence fails', async () => {
    mockSaveJournalLayoutPreference.mockRejectedValueOnce(new Error('storage unavailable'));
    const journal = renderHook(() => useJournalLayoutPreference());
    const drawer = renderHook(() => useJournalLayoutPreference());
    await waitFor(() => expect(drawer.result.current.loaded).toBe(true));

    await act(async () => {
      await expect(drawer.result.current.setPreference('compact')).rejects.toThrow('storage unavailable');
    });

    expect(journal.result.current.preference).toBe('cards');
  });

  it('does not emit analytics when persistence fails', async () => {
    mockSaveJournalLayoutPreference.mockRejectedValueOnce(new Error('storage unavailable'));
    const { result } = renderHook(() => useJournalLayoutPreference());

    await waitFor(() => expect(result.current.loaded).toBe(true));

    await expect(result.current.setPreference('compact')).rejects.toThrow('storage unavailable');

    expect(result.current.preference).toBe('cards');
    expect(mockTrackProductEvent).not.toHaveBeenCalled();
  });
});
