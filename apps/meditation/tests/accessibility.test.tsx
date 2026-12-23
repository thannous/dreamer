/* eslint-disable @typescript-eslint/no-require-imports -- Jest hoists module factories above imports. */
import { act, fireEvent, render, screen } from '@testing-library/react-native-legacy';
import React from 'react';
import * as ReactNative from 'react-native';

import { NightBackground } from '@/components/atmosphere/NightBackground';
import { ProgressScrubber } from '@/components/player/ProgressScrubber';
import { SessionCard } from '@/components/session/SessionCard';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { SESSION_BY_ID } from '@/content/sessions';
import { SEEK_STEP_SEC } from '@/lib/audio';

jest.mock('@/context/LibraryContext', () => ({ useLibraryMetadata: () => ({ favorites: [] }) }));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));

jest.mock('@/components/session/SessionArtwork', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SessionArtwork: ({ children }: React.PropsWithChildren) => React.createElement(View, null, children),
  };
});

jest.mock('@/context/SubscriptionContext', () => ({
  useSubscription: () => ({ isPlus: false }),
}));

/**
 * Accessibility invariants.
 *
 * These are the failures that never show up in a screenshot: a control that
 * clips at 200% text scaling, a decorative gradient read aloud, a slider a
 * screen reader cannot move.
 */
describe('text scaling', () => {
  // A fixed height clips the label instead of growing with it. Minimum heights
  // keep the 44pt target at normal scale and let the control grow beyond it.
  const hasFixedHeight = (style: unknown): boolean => {
    const flat = JSON.stringify(style ?? {});
    return /"height":\s*\d/.test(flat);
  };

  it('the button grows with its text rather than clipping it', () => {
    render(<Button label="Commencer" />);
    expect(hasFixedHeight(screen.getByRole('button').props.style)).toBe(false);
  });

  it('the chip grows with its text', () => {
    render(<Chip label="10 min" onPress={() => {}} />);
    expect(hasFixedHeight(screen.getByRole('button').props.style)).toBe(false);
  });

  it('the text field grows with its content', () => {
    render(<TextField label="Email" hideLabel />);
    expect(hasFixedHeight(screen.getByLabelText('Email').props.style)).toBe(false);
  });

  it('leaves font scaling on', () => {
    // Disabling it would be the easy way to stop things clipping, and it is
    // exactly what breaks the app for someone who needs larger type.
    render(<Button label="Commencer" />);
    expect(screen.getByText('Commencer').props.allowFontScaling).not.toBe(false);
  });

  it('lets native Dynamic Type scale the line box once, including a larger local font', () => {
    const dimensions = jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({
      width: 368,
      height: 800,
      scale: 3,
      fontScale: 2,
    });

    const view = render(<Text variant="h1">Titre agrandi</Text>);

    expect(ReactNative.StyleSheet.flatten(screen.getByText('Titre agrandi').props.style)).toEqual(
      expect.objectContaining({ lineHeight: 34 })
    );

    // The lunar dial supplies a larger line box than the display variant.
    // Native text scales that box together with the font, up to its 125% limit.
    view.rerender(
      <Text variant="display" maxFontSizeMultiplier={1.25} style={{ fontSize: 58, lineHeight: 68 }}>
        10 min
      </Text>
    );
    expect(ReactNative.StyleSheet.flatten(screen.getByText('10 min').props.style)).toEqual(
      expect.objectContaining({ lineHeight: 68 })
    );
    expect(screen.getByText('10 min').props.maxFontSizeMultiplier).toBe(1.25);
    dimensions.mockRestore();
  });

  it('leaves room for the foot of Fraunces letters on Android', () => {
    const platform = jest.replaceProperty(ReactNative.Platform, 'OS', 'android');
    const lineHeight = (text: string) =>
      ReactNative.StyleSheet.flatten(screen.getByText(text).props.style).lineHeight;
    const initial = ReactNative.Dimensions.get('window');
    const at = (fontScale: number) =>
      act(() => ReactNative.Dimensions.set({ window: { ...initial, fontScale } }));

    at(1);
    render(<><Text variant="h1">Réglages</Text><Text variant="saga">Programmes</Text><Text variant="body">Texte</Text></>);
    expect(lineHeight('Réglages')).toBe(35);
    expect(lineHeight('Programmes')).toBe(55);

    // Android 14 grows the two metrics unequally: the font's own height wins.
    at(2);
    expect(lineHeight('Réglages')).toBeUndefined();
    expect(lineHeight('Texte')).toBe(24);
    act(() => ReactNative.Dimensions.set({ window: initial }));
    platform.restore();
  });

  it('keeps a caller line height so a larger display figure is not cropped', () => {
    render(
      <Text variant="display" style={{ fontSize: 58, lineHeight: 68 }}>
        10 min
      </Text>
    );

    // The caller's box replaces the variant's 40pt one; native Dynamic Type
    // then scales both metrics together, so they stay unscaled here.
    expect(ReactNative.StyleSheet.flatten(screen.getByText('10 min').props.style)).toEqual(
      expect.objectContaining({ fontSize: 58, lineHeight: 68 })
    );
  });

  it('lets a session card title grow instead of clipping it to one line', () => {
    render(
      <SessionCard
        session={SESSION_BY_ID['sleep-descent']}
        testID="a11y.session.sleep-descent"
      />
    );

    const title = screen.getByTestId('a11y.session.sleep-descent.title');
    expect(title.props.numberOfLines).toBeUndefined();
    expect(title.props.allowFontScaling).not.toBe(false);
    expect(hasFixedHeight(screen.getByRole('button').props.style)).toBe(false);
    expect(screen.getByTestId('a11y.session.sleep-descent.access')).toHaveTextContent('Free');
    expect(screen.getByRole('button').props.accessibilityLabel).toEqual(
      expect.stringContaining('Free')
    );
  });
});

describe('decorative layers', () => {
  it('keeps the atmosphere out of the accessibility tree', () => {
    const { toJSON } = render(<NightBackground />);
    const root = JSON.parse(JSON.stringify(toJSON()));
    expect(root.props.accessibilityElementsHidden).toBe(true);
    expect(root.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});

describe('progress scrubber', () => {
  it('announces its position as a value, not as a bar', () => {
    render(<ProgressScrubber positionSec={60} durationSec={600} onSeek={() => {}} />);
    const scrubber = screen.getByRole('adjustable');

    expect(scrubber.props.accessibilityValue).toEqual({ min: 0, max: 600, now: 60 });
  });

  it('handles native taps and browser clicks without ever passing an invalid position', () => {
    const onSeek = jest.fn();
    render(<ProgressScrubber positionSec={60} durationSec={600} onSeek={onSeek} />);
    const scrubber = screen.getByRole('adjustable');
    fireEvent(scrubber, 'layout', { nativeEvent: { layout: { width: 200 } } });
    fireEvent.press(scrubber, { nativeEvent: { locationX: 0, offsetX: 100 } });
    fireEvent.press(scrubber, { nativeEvent: { offsetX: 150 } });
    fireEvent.press(scrubber, { nativeEvent: {} });
    expect(onSeek.mock.calls).toEqual([[0], [450]]);
  });

  it('can be moved without touching a four-pixel bar', () => {
    const onSeek = jest.fn();
    render(<ProgressScrubber positionSec={60} durationSec={600} onSeek={onSeek} />);
    const scrubber = screen.getByRole('adjustable');

    fireEvent(scrubber, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(onSeek).toHaveBeenCalledWith(60 + SEEK_STEP_SEC);

    fireEvent(scrubber, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(onSeek).toHaveBeenCalledWith(60 - SEEK_STEP_SEC);
  });

  it('does not seek past either end', () => {
    const onSeek = jest.fn();
    render(<ProgressScrubber positionSec={5} durationSec={600} onSeek={onSeek} />);

    fireEvent(screen.getByRole('adjustable'), 'accessibilityAction', {
      nativeEvent: { actionName: 'decrement' },
    });
    expect(onSeek).toHaveBeenCalledWith(0);
  });
});
