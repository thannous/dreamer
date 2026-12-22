/* @jest-environment jsdom */
import React from 'react';
import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react';

import type { ThemeMode } from '@/shared/design/types';
import { JournalCoverPlate } from '../JournalCoverPlate';

let mockMode: ThemeMode = 'dark';

jest.mock('@/apps/dreamer/features/journal/ui/JournalRunningHead', () => ({ RUNNING_HEAD_GAP: 20, RUNNING_HEAD_HEIGHT: 44 }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('@/shared/design/ThemeContext', () => {
  const { DarkTheme, LightTheme } = jest.requireActual('@/shared/design/journalTheme') as typeof import('@/shared/design/journalTheme');
  return { useTheme: () => ({ mode: mockMode, ambience: mockMode, colors: mockMode === 'dark' ? DarkTheme : LightTheme }) };
});

describe('JournalCoverPlate', () => {
  it.each([
    ['dark', 'painting'], ['dark', 'seal'], ['light', 'painting'], ['light', 'seal'],
  ] as const)('stands in place before its heading is measured: %s, %s', (mode: ThemeMode, cover: string) => {
    mockMode = mode;
    const page = (titleHeight: number | null) => (
      <JournalCoverPlate height={613} titleHeight={titleHeight} head={null} picture={cover === 'painting' ? <hr /> : null}>
        <h1>La mer calme</h1>
      </JournalCoverPlate>
    );
    const { container, rerender } = render(page(null));
    const first = container.innerHTML;
    expect(first).toContain('La mer calme');
    rerender(page(163));
    expect(container.innerHTML).toBe(first);

    // A heading of many lines grows the plate by itself: its measure moves neither of the two.
    const places = () => {
      const plate = container.firstElementChild as HTMLElement;
      const painting = plate.firstElementChild as HTMLElement;
      const heading = plate.lastElementChild as HTMLElement;
      return [plate, painting, heading].map(box => box.getAttribute('style'));
    };
    const before = places();
    rerender(page(420));
    expect(places()).toEqual(before);
  });
});
