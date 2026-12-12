import { afterEach, expect, it, jest } from '@jest/globals';
import { cleanup, fireEvent, render } from '@testing-library/react-native-legacy';
import Gradient, { getLinearGradientBackgroundImage } from 'expo-linear-gradient/build/NativeLinearGradient.web';
import React from 'react';
import { StyleSheet } from 'react-native';

afterEach(cleanup);
const colors = ['#112233', '#445566'] as const;

// Navigation hides retained screens at 0x0. Only diagonal gradients need
// layout state, and their last useful aspect ratio survives that transition.
it('draws axial gradients without a layout subscription and preserves caller callbacks', () => {
  const view = render(<Gradient testID="wash" colors={colors} />);
  expect(view.getByTestId('wash').props.onLayout).toBeUndefined();
  const onLayout = jest.fn();
  view.rerender(<Gradient testID="wash" colors={colors} startPoint={[1, 0.5]} endPoint={[0, 0.5]} onLayout={onLayout} />);
  expect(view.getByTestId('wash').props.onLayout).toBe(onLayout);
});

it('remeasures diagonal gradients on visible resizes', () => {
  const onLayout = jest.fn();
  const view = render(<Gradient testID="wash" colors={colors} endPoint={[1, 1]} onLayout={onLayout} />);
  const resize = (width: number, height: number) =>
    fireEvent(view.getByTestId('wash'), 'layout', { nativeEvent: { layout: { width, height } } });
  const image = () => StyleSheet.flatten(view.getByTestId('wash').props.style).backgroundImage;
  const expected = (w: number, h: number) => getLinearGradientBackgroundImage(colors, null, null, [1, 1], w, h);
  resize(100, 200);
  expect(image()).toEqual(expected(100, 200));
  resize(0, 0);
  expect(image()).toEqual(expected(100, 200));
  resize(200, 100);
  expect(image()).toEqual(expected(200, 100));
  expect(onLayout).toHaveBeenCalledTimes(3);
});
