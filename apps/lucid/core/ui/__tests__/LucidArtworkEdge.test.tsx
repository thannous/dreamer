/** @jest-environment jsdom */
import React from 'react';
import { render } from '@testing-library/react';

import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { LucidArtworkEdge, lucidArtworkDepth } from '../LucidArtworkEdge';

jest.mock('react-native', () => ({
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {} },
}));
jest.mock('expo-linear-gradient', () => ({
  LinearGradient: () => <div data-testid="fade" />,
}));

test.each(['scene', 'landscape', 'edge'] as const)('%s keeps paper out of the picture and fades only at night', placement => {
  const paper = getNoctaliaPalette('light').background;
  const night = getNoctaliaPalette('dark').background;
  const view = render(<LucidArtworkEdge ground={paper} placement={placement} />);
  expect(view.queryByTestId('fade')).toBeNull();
  expect(view.container.querySelector('path')?.getAttribute('fill')).toBe(paper);
  view.rerender(<LucidArtworkEdge ground={night} placement={placement} />);
  expect(view.queryByTestId('fade')).not.toBeNull();
  expect(view.container.querySelector('path')).toBeNull();
});

test('the status bar follows the sides of the arc, accounting for overlapping copy and the Atlas gap', () => {
  expect(lucidArtworkDepth(undefined)).toBeUndefined();
  expect(lucidArtworkDepth(386, 24)).toBe(322);
  expect(lucidArtworkDepth(328, 0, 0)).toBe(304);
});
