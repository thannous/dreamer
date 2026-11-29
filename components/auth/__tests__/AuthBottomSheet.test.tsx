/* @jest-environment jsdom */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { AuthBottomSheet, AuthBottomSheetProvider, type AuthBottomSheetProps } from '@/components/auth/AuthBottomSheet';

jest.mock('@/shared/ui/StandardBottomSheet', () => ({
  StandardBottomSheet: ({ title }: { title: string }) => <div data-testid="standard-sheet">{title}</div>,
}));

const props: AuthBottomSheetProps = { visible: true, onClose: () => undefined, title: 'Sign in', actions: { primaryLabel: 'Continue', onPrimary: () => undefined } };

describe('AuthBottomSheet', () => {
  afterEach(cleanup);

  it('draws the standard sheet when the host provides none (Dreamer)', () => {
    render(<AuthBottomSheet {...props} />);
    expect(screen.getByTestId('standard-sheet').textContent).toBe('Sign in');
  });

  it("draws the host's sheet with the same props", () => {
    const HostSheet = jest.fn(({ title }: AuthBottomSheetProps) => <div data-testid="host-sheet">{title}</div>);
    render(<AuthBottomSheetProvider value={HostSheet}><AuthBottomSheet {...props} /></AuthBottomSheetProvider>);
    expect(screen.getByTestId('host-sheet').textContent).toBe('Sign in');
    expect(screen.queryByTestId('standard-sheet')).toBeNull();
    expect(HostSheet.mock.calls[0][0]).toEqual(props);
  });
});
