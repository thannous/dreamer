import React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import type { CSSStyle } from 'react-native-reanimated';
import { render, type RenderResult } from '@testing-library/react-native-legacy';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { PaintingCanvas } from '@/apps/dreamer/features/journal/story/PaintingCanvas';
import { WaitingStars } from '@/apps/dreamer/features/journal/story/WaitingStars';
import { SavedDreamMoment } from '@/apps/dreamer/features/journal/ui/SavedDreamMoment';

// A page left while its dream is read or painted stays mounted under the next screen. An
// endless loop there asks for every frame of the screen that covers it.

let mockOnScreen = true;
jest.mock('@/shared/ui/headerStretch', () => ({ useOnScreen: () => mockOnScreen }));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-haptics', () => ({ impactAsync: async () => undefined, ImpactFeedbackStyle: {} }));

const loops = (view: RenderResult) => {
  const styles = new Set<CSSStyle<ViewStyle>>();
  view.UNSAFE_root.findAll(node => Boolean(node.props.style)).forEach(node => {
    const style = StyleSheet.flatten(node.props.style) as CSSStyle<ViewStyle>;
    if (style?.animationIterationCount === 'infinite' && typeof node.type === 'string') styles.add(style);
  });
  return [...styles];
};

describe('the loops of a dream being read or painted', () => {
  beforeEach(() => {
    mockOnScreen = true;
  });

  const waits: [string, number, () => React.JSX.Element][] = [
    ['the waiting stars', 5, () => <WaitingStars />],
    ['the band and the brush of a painting', 2, () => <PaintingCanvas travel={200} ink="#ffffff" />],
    ["the seal's stars", 6, () => <SavedDreamMoment phase="reading" />],
  ];
  waits.forEach(([name, count, page]) => it(`${name} pause behind another screen and take up again in front`, () => {
    const view = render(page());
    const front = loops(view);
    expect(front).toHaveLength(count);
    expect(front.every(style => style.animationPlayState === 'running')).toBe(true);

    mockOnScreen = false;
    view.rerender(page());
    // Only the play state changes: any other difference would start the loop over.
    expect(loops(view)).toEqual(front.map(style => ({ ...style, animationPlayState: 'paused' })));

    mockOnScreen = true;
    view.rerender(page());
    expect(loops(view)).toEqual(front);
  }));
});
