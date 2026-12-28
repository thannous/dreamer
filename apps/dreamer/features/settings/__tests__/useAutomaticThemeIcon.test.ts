import { renderHook } from '@testing-library/react-native-legacy';
import { expect, it, jest } from '@jest/globals';

import { useAutomaticThemeIcon } from '../useAutomaticThemeIcon';

let mockWindow = { width: 402, height: 874 };
jest.mock('@/shared/design/ContentWindowContext', () => ({ useContentWindow: () => mockWindow }));

it('never draws a tablet as an iPhone', () => {
  expect(renderHook(() => useAutomaticThemeIcon()).result.current).toBe('iphone');
  mockWindow = { width: 834, height: 1210 };
  expect(renderHook(() => useAutomaticThemeIcon()).result.current).toBe('circle.lefthalf.filled');
});
