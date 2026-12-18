/* @jest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import { BottomSheet } from '@/shared/ui/BottomSheet';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 84 }) }));
jest.mock('react-native', () => {
  const stub = require('@/tests/react-native-stub');
  const React = require('react');
  const View = ({ children, className }: any) => React.createElement('div', { 'data-class': className }, children);
  return { ...stub, Platform: { ...stub.Platform, OS: 'ios' }, View, ScrollView: View };
});
jest.mock('expo-asset', () => ({ Asset: { fromModule: (source: unknown) => ({ uri: String(source) }) } }));

jest.mock('@expo/ui/swift-ui', () => {
  const React = require('react');
  return {
    Host: ({ children }: any) => <div>{children}</div>,
    Group: ({ children, modifiers }: any) => <div data-testid="surface" data-style={JSON.stringify(modifiers)}>{children}</div>,
    BottomSheet: ({ children, isPresented, onIsPresentedChange, onDismiss }: any) => (
      <div role="dialog" data-presented={isPresented}>
        {children}
        <button onClick={() => onIsPresentedChange(false)}>Swipe</button>
        <button onClick={onDismiss}>Finish</button>
      </div>
    ),
  };
});

afterEach(cleanup);

it('keeps the same iOS surface between the request and SwiftUI dismissal', () => {
  const request = jest.fn();
  const finish = jest.fn();
  const sheet = (visible: boolean) => (
    <BottomSheet visible={visible} onClose={request} onDismissedIOS={finish} surfaceColor="#16233b">
      Preview
    </BottomSheet>
  );
  const { rerender } = render(sheet(true));
  const surface = screen.getByTestId('surface');
  const background = surface.getAttribute('data-style');
  expect(background).toContain('presentationBackground');
  fireEvent.click(screen.getByText('Swipe'));
  expect(request).toHaveBeenCalledTimes(1);
  rerender(sheet(false));
  expect(screen.getByRole('dialog').getAttribute('data-presented')).toBe('false');
  expect(screen.getByTestId('surface')).toBe(surface);
  expect(surface.getAttribute('data-style')).toBe(background);
  expect(finish).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Finish'));
  expect(finish).toHaveBeenCalledTimes(1);
});

// The iOS sheet paints its own background up to its edges; content that painted it again showed
// a seam where it stops short of the sheet.
it('on iOS leaves the background to the platform sheet', () => {
  const { container } = render(
    <BottomSheet visible onClose={() => {}} testID="sheet.ios">
      Sheet content
    </BottomSheet>
  );
  const classes = [...container.querySelectorAll('[data-class]')].map((node) => node.getAttribute('data-class'));
  expect(classes.some((value) => value?.includes('px-6'))).toBe(true);
  expect(classes.some((value) => value?.includes('bg-ink-solid'))).toBe(false);
});
