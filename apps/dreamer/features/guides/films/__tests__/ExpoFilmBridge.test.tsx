/** @jest-environment jsdom */
import React from 'react';
import { Platform } from 'react-native';
import { act, cleanup, render } from '@testing-library/react';

// Exercise the installed Expo bridge, including its effects, with only the native view stubbed.
const mockInject = jest.fn();
let mockMessage: (event: { nativeEvent: { data: string } }) => void;
jest.mock('@expo/dom-webview', () => ({
  WebView: (props: {
    ref: React.Ref<unknown>;
    onMessage: typeof mockMessage;
  }) => {
    require('react').useImperativeHandle(props.ref, () => ({ injectJavaScript: mockInject }), []);
    mockMessage = props.onMessage;
    return null;
  },
}));
jest.mock('react-native', () => jest.requireActual('@/tests/react-native-stub'));
const { WebView } = require('expo/dom/internal');
const scene = (offsetMs: number) => (
  <WebView filePath="DreamScene.html" dom={{ overrideUri: 'about:blank' }} offsetMs={offsetMs} />
);
const ready = () => mockMessage({ nativeEvent: { data: JSON.stringify({ type: '$$dom_ready', data: null }) } });

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  mockInject.mockReset();
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

it('waits for the iOS DOM listener and sends the latest film position on each ready signal', () => {
  const { rerender } = render(scene(0));
  rerender(scene(6000));
  expect(mockInject).not.toHaveBeenCalled();
  ready();
  expect(mockInject).toHaveBeenCalledTimes(1);
  expect(mockInject).toHaveBeenLastCalledWith(expect.stringContaining('"offsetMs":6000'));
  rerender(scene(12000));
  expect(mockInject).toHaveBeenCalledTimes(2);
  ready();
  expect(mockInject).toHaveBeenCalledTimes(3);
  expect(mockInject).toHaveBeenLastCalledWith(expect.stringContaining('"offsetMs":12000'));
});

it('can close during loading without addressing a missing native view', () => {
  render(scene(0)).unmount();
  expect(mockInject).not.toHaveBeenCalled();
});

it('keeps the existing first update on Android', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  render(scene(0));
  expect(mockInject).toHaveBeenCalledWith(expect.stringContaining('"offsetMs":0'));
});

it('only discards a missing-view rejection when that specific view is already gone', async () => {
  const report = jest.spyOn(console, 'error').mockImplementation(() => {});
  const missing = Object.assign(new Error('DomWebView'), { code: 'ERR_VIEW_NOT_FOUND' });
  const { unmount } = render(scene(0));
  mockInject.mockRejectedValueOnce(missing);
  await act(async () => { ready(); });
  expect(report).toHaveBeenCalledWith(missing);
  report.mockClear();
  mockInject.mockRejectedValueOnce(missing);
  await act(async () => { ready(); unmount(); });
  expect(report).not.toHaveBeenCalled();
});

it('reports other injection failures even if the player closes', async () => {
  const report = jest.spyOn(console, 'error').mockImplementation(() => {});
  const error = new Error('injection failed');
  const { unmount } = render(scene(0));
  mockInject.mockRejectedValueOnce(error);
  await act(async () => { ready(); unmount(); });
  expect(report).toHaveBeenCalledWith(error);
});
