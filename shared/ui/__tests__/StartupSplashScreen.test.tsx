import React from 'react';
import { cleanup, render } from '@testing-library/react-native';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import StartupSplashScreen from '@/shared/ui/StartupSplashScreen';

describe('Native startup splash', () => {
  afterEach(cleanup);

  it('finishes exactly once', async () => {
    const onDone = jest.fn();
    const view = await render(<StartupSplashScreen onDone={onDone} />);
    expect(onDone).not.toHaveBeenCalled();

    await view.rerender(<StartupSplashScreen done onDone={onDone} />);
    await view.rerender(<StartupSplashScreen done onDone={onDone} />);

    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
