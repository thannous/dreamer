/* @jest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { setAudioModeAsync } from 'expo-audio';

import { useLucidCuePlayer } from '@/apps/lucid/core/hooks/useLucidCuePlayer';

const mockPlayer = {
  loop: false,
  pause: jest.fn(),
  play: jest.fn(),
  seekTo: jest.fn(async () => undefined),
  volume: 1,
};

jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(async () => undefined),
  useAudioPlayer: () => mockPlayer,
  useAudioPlayerStatus: () => ({ isLoaded: true, playing: false }),
}));

const FILE = 'lucid_cue_chime.wav';

describe('useLucidCuePlayer', () => {
  beforeEach(() => jest.clearAllMocks());

  it('plays the cue and reports that it sounded', async () => {
    const { result } = renderHook(() => useLucidCuePlayer(FILE));
    await act(async () => expect(await result.current.play(FILE, 1_200)).toBe(true));
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  });

  it.each(['audio session', 'seek'])('stays silent when stopped during the %s', async (step) => {
    let ready: () => void = () => undefined;
    const pending = new Promise<undefined>((resolve) => { ready = () => resolve(undefined); });
    if (step === 'seek') mockPlayer.seekTo.mockReturnValueOnce(pending);
    else jest.mocked(setAudioModeAsync).mockReturnValueOnce(pending as never);
    const { result } = renderHook(() => useLucidCuePlayer(FILE));
    await act(async () => {
      const playing = result.current.play(FILE, 1_200);
      await Promise.resolve();
      await Promise.resolve();
      const stopping = result.current.stop();
      ready();
      await stopping;
      expect(await playing).toBe(false);
    });
    expect(mockPlayer.play).not.toHaveBeenCalled();
  });
});
