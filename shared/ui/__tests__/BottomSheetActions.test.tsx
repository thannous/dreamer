import React from 'react';
import { render } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';

import { BottomSheetPrimaryAction } from '@/shared/ui/BottomSheetActions';

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: () => null,
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    colors: {},
    mode: 'light',
  }),
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    action: {
      primary: '#d6a86f',
      primaryBorder: '#b27a42',
      primaryText: '#21180f',
    },
    status: {
      danger: {
        background: '#fee',
        border: '#c00',
        text: '#900',
      },
    },
  }),
}));

describe('BottomSheetPrimaryAction', () => {
  it('keeps its accessible name and exposes busy state while loading', async () => {
    const view = await render(
      <BottomSheetPrimaryAction
        label="Start analysis"
        onPress={jest.fn()}
        state="loading"
        testID="analysis-action"
      />
    );

    const action = view.getByTestId('analysis-action');
    expect(action.props.accessibilityLabel).toBe('Start analysis');
    expect(action.props.accessibilityState).toEqual({
      busy: true,
      disabled: true,
    });
  });
});
