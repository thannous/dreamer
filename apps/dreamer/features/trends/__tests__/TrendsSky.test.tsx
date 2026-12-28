import React from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { act, fireEvent, render } from '@testing-library/react-native-legacy';
import { describe, expect, it, jest } from '@jest/globals';

import { TrendsSky } from '@/apps/dreamer/features/trends/TrendsSky';
import { SkyJourney } from '@/apps/dreamer/features/trends/SkyJourney';
import { TrendsSkyPoster } from '@/apps/dreamer/features/trends/TrendsSkyPoster';
import { getSkyHeight, SKY_HEIGHT } from '@/apps/dreamer/features/trends/DreamSkyBackdrop';
import { ConstellationLayer, placeStars, settleNext, StarField } from '@/apps/dreamer/features/trends/TrendsSkyField';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { shareViewImage } from '@/apps/dreamer/features/journal/share/shareViewImage';
import { planSkyReplay } from '@/apps/dreamer/features/trends/sky';
import * as crystalPaths from '@/apps/dreamer/features/trends/crystalPaths';
import { Circle } from 'react-native-svg';
import type { DreamSky, SkyConstellation } from '@/apps/dreamer/features/trends/sky';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

// With VoiceOver or TalkBack the stars cannot be touched one by one: the sky must let a
// screen reader step from dream to dream and open the one it is on, as a finger would.

// Counted, so a replay's steps can be shown to leave the painting and the chips alone.
const mockRenders = { painting: 0, medallion: 0 };
jest.mock('react-native-gesture-handler', () => {
  const passthrough = ({ children }: React.PropsWithChildren) => children;
  const chain = () => pan;
  const pan = { enabled: chain, activeOffsetX: chain, failOffsetY: chain, onStart: chain, onUpdate: chain, onEnd: chain };
  return { Gesture: { Pan: chain }, GestureDetector: passthrough, GestureHandlerRootView: passthrough };
});
let mockInView = false;
jest.mock('@/apps/dreamer/features/trends/useSkyVisible', () => ({
  SkyPreviewOpen: require('react').createContext(false),
  useSkyVisible: (enabled: boolean) => ({ visible: enabled && mockInView, onLayout: jest.fn() }),
}));
jest.mock('@/apps/dreamer/features/trends/SkyMonthlyPrint', () => ({ SkyMonthlyPrint: () => null }));
jest.mock('expo-router', () => ({ router: { push: () => {} } }));
jest.mock('expo-image', () => {
  const { Image } = require('react-native');
  const React = require('react');
  return { Image: (props: object) => { mockRenders.painting += 1; return React.createElement(Image, props); } };
});
jest.mock('expo-haptics', () => {
  const { jest: mock } = require('@jest/globals');
  return {
    notificationAsync: mock.fn(async () => {}),
    impactAsync: mock.fn(async () => {}),
    selectionAsync: mock.fn(async () => {}),
    NotificationFeedbackType: { Success: 'success' },
    ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  };
});
jest.mock('@/apps/dreamer/features/journal/symbols/SymbolMedallion', () => ({
  SymbolMedallion: () => { mockRenders.medallion += 1; return null; },
}));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/apps/dreamer/features/journal/share/shareViewImage', () => {
  const { jest: mock } = require('@jest/globals');
  return { shareViewImage: mock.fn(async () => {}) };
});

const dream = (day: number, title: string): DreamAnalysis => ({
  id: new Date(2026, 9, day, 6).getTime(),
  transcript: 'x',
  title,
  interpretation: '',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType: 'Symbolic Dream',
});
const older = dream(12, 'The flooded hall');
const newer = dream(14, '');
const sky: DreamSky = {
  stars: [
    { dream: older, x: 0.3, y: 0.4, analyzed: true, fullMoon: false },
    { dream: newer, x: 0.8, y: 0.6, analyzed: false, fullMoon: false },
  ],
  constellations: [],
  total: 2,
  start: new Date(2026, 9, 10).getTime(),
  end: new Date(2026, 9, 16).getTime(),
  middle: new Date(2026, 9, 13).getTime(),
  nightCount: 7,
  nights: [],
  todayNoted: true,
  todayX: 13 / 14,
  fullMoons: [],
};
const t = (key: string, params?: Record<string, string | number>) => (key === 'trends.nights.untitled' ? 'Untitled dream'
  : params ? `${key} ${Object.entries(params).map(([name, value]) => `${name}=${value}`).join(' ')}` : key);
const formatDate = (value: Date | number) => `day ${new Date(value).getDate()}`;

type SkyProps = Partial<React.ComponentProps<typeof TrendsSky>>;
const screenFor = (props: SkyProps = {}) => (
  <TrendsSky sky={sky} lit reduced={false} t={t} formatNumber={String} formatDate={formatDate}
    onOpenDream={jest.fn()} onOpenUnanalyzed={jest.fn()} onOpenSymbol={jest.fn()} nameOfSymbol={() => undefined}
    onCaptureDream={jest.fn()} {...props} />
);
const renderView = (props: SkyProps = {}) => render(screenFor(props));
const renderSky = (onOpenDream: (dream: DreamAnalysis) => void) => renderView({ onOpenDream }).getByTestId('trends.sky.canvas');

it('deepens the sky with a tablet\'s width and leaves phones, on their side too, as they are', () => {
  expect(getSkyHeight(354, { width: 402, height: 874 })).toBe(SKY_HEIGHT);
  expect(getSkyHeight(867, { width: 915, height: 412 })).toBe(SKY_HEIGHT);
  for (const [width, height] of [[744, 1133], [834, 1210], [1114, 834], [1280, 1032]]) {
    const tall = getSkyHeight(width - 48, { width, height });
    expect(tall).toBeGreaterThan(SKY_HEIGHT);
    expect(tall).toBeLessThan(height / 2);
  }
  const { placed } = placeStars(sky, 1066, false, false, 384);
  const [low, high] = [placed[1], placed[0]];
  expect(low.y - high.y).toBeCloseTo(0.2 * (384 - 52));
});

it('reveals only the chronological prefix if the lens changes while scrolling to a replay', () => {
  const { placed } = placeStars(sky, 320, false);
  const preview = (bright: DreamAnalysis) => (
    <StarField placed={placed} shown={1} width={320} lit={false} reduced={false} focus={null}
      bright={new Set([getDreamIdentityKey(bright)])} />
  );
  const view = render(preview(newer));
  const halos = () => view.UNSAFE_root.findAll(node => node.type === Circle && node.props.testID === 'trends.sky.halo');
  expect(halos()).toHaveLength(0);
  expect(view.getByTestId('trends.sky.stars.dimmed')).toBeTruthy();
  view.rerender(preview(older));
  expect(halos()).toHaveLength(1);
  expect(view.queryByTestId('trends.sky.stars.dimmed')).toBeNull();
});

it('looks for a pair only when opening the map and reuses it while the map stays open', () => {
  const findPair = jest.fn(() => ({ stars: [0, 1] as [number, number], reason: 'memory' as const }));
  const onReadTogether = jest.fn();
  const view = render(<SkyJourney {...screenFor({ reduced: true, onReadTogether }).props}
    language="en" journal={[older, newer]} today={sky.end} findPair={findPair} />);
  expect(view.getByTestId('trends.orbit.open')).toBeTruthy();
  expect(findPair).not.toHaveBeenCalled();
  fireEvent.press(view.getByTestId('trends.voyage.map'));
  fireEvent.press(view.getByTestId('trends.voyage.print'));
  fireEvent.press(view.getByTestId('trends.sky.pair.read'));
  expect(findPair).toHaveBeenCalledTimes(1);
  expect(onReadTogether).toHaveBeenCalledWith(older, newer);
});

it('keeps the requested orbit entry and subsequent choices distinct at the same timestamp', () => {
  const a = { ...older, remoteId: 7 };
  const b = { ...older, remoteId: 8, title: 'The other dream' };
  const onOpenDream = jest.fn();
  const sharedTime = { ...sky, stars: [{ ...sky.stars[0], dream: a }, { ...sky.stars[1], dream: b }] };
  const view = render(<SkyJourney {...screenFor({ sky: sharedTime, focusIndex: 1, reduced: true, onOpenDream }).props}
    language="en" journal={[a, b]} today={sky.end} />);
  expect(view.getByTestId('trends.sky.timeline')).toBeTruthy();
  expect(view.queryByTestId('trends.orbit.open')).toBeNull();
  fireEvent.press(view.getByTestId('trends.voyage.planet'));
  expect(view.queryByTestId('trends.sky.timeline')).toBeNull();
  expect(view.queryByTestId('trends.aurora')).toBeNull();
  fireEvent.press(view.getByTestId('trends.orbit.open'));
  expect(onOpenDream).toHaveBeenLastCalledWith(b);
  expect(view.queryByTestId('trends.passages')).toBeNull();
  expect(view.queryByTestId('trends.expand.passages')).toBeNull();
  fireEvent(view.getByTestId('trends.orbit.scene'), 'layout', { nativeEvent: { layout: { width: 320, height: 280 } } });
  fireEvent.press(view.getByTestId('trends.orbit.dream.0'));
  fireEvent.press(view.getByTestId('trends.orbit.open'));
  expect(onOpenDream).toHaveBeenLastCalledWith(a);
});

describe('TrendsSky with a screen reader', () => {
  it('keeps the web canvas and restores keyboard focus when a page button disappears', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const onChangePage = jest.fn();
    const view = renderView({ sky: { ...sky, page: 0, total: 366 }, onChangePage });
    const canvas = view.getByTestId('trends.sky.canvas');
    const instance = view.UNSAFE_getAllByType(View).find(node => node.props.testID === 'trends.sky.canvas')!.instance;
    const focus = jest.spyOn(instance, 'focus');
    expect(focus).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId('trends.sky.older'));
    expect(onChangePage).toHaveBeenCalledWith(1);
    view.rerender(screenFor({ sky: { ...sky, page: 1, total: 366, stars: [sky.stars[0]] }, onChangePage }));
    expect(view.getByTestId('trends.sky.canvas')).toBe(canvas);
    expect(canvas.props.accessibilityLabel).toContain('trends.sky.page page=2 total=2');
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('announces the new sky on native and keeps the unread link scoped to the period', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    const props = { onChangePage: jest.fn(), periodUnread: 366, onOpenUnanalyzed: jest.fn() };
    const view = renderView({ ...props, sky: { ...sky, page: 0, total: 366 } });
    fireEvent.press(view.getByTestId('trends.sky.older'));
    view.rerender(screenFor({ ...props, sky: { ...sky, page: 1, total: 366, stars: [sky.stars[1]] } }));
    expect(announce).toHaveBeenCalledWith(expect.stringContaining('trends.sky.page page=2 total=2'));
    const link = view.getByTestId('trends.sky.legend.toAnalyze');
    expect(link.props.accessibilityLabel).toBe('trends.sky.legend.period_to_analyze, 366');
    fireEvent.press(link);
    expect(props.onOpenUnanalyzed).toHaveBeenCalledTimes(1);
    announce.mockRestore();
  });

  it('starts on the newest dream, steps back to an older one and opens it', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const onOpenDream = jest.fn();
    const canvas = renderSky(onOpenDream);

    expect(canvas.props.accessibilityRole).toBe('adjustable');
    expect(canvas.props['aria-valuetext']).toBe('Untitled dream, day 14');

    fireEvent(canvas, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(canvas.props['aria-valuetext']).toBe('The flooded hall, day 12, dream.type.symbolic');
    // Already on the oldest dream: it stays there.
    fireEvent(canvas, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    fireEvent(canvas, 'accessibilityTap');

    expect(onOpenDream).toHaveBeenCalledTimes(1);
    expect(onOpenDream).toHaveBeenCalledWith(older);
  });

  it('tells TalkBack where it stands and opens through its own action', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    const onOpenDream = jest.fn();
    const canvas = renderSky(onOpenDream);

    fireEvent(canvas, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    fireEvent(canvas, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    fireEvent(canvas, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });

    expect(announce.mock.calls).toEqual([['The flooded hall, day 12, dream.type.symbolic'], ['Untitled dream, day 14']]);
    expect(onOpenDream).toHaveBeenCalledWith(newer);
  });

  it('takes the keyboard on the web: arrows step and ring the star, Enter opens it', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const onOpenDream = jest.fn();
    const view = renderView({ onOpenDream });
    const canvas = view.getByTestId('trends.sky.canvas');
    fireEvent(canvas, 'layout', { nativeEvent: { layout: { width: 300, height: 280 } } });
    const key = (name: string) => {
      const preventDefault = jest.fn();
      fireEvent(view.getByTestId('trends.sky.canvas'), 'keyDown', { key: name, preventDefault });
      return preventDefault;
    };

    expect(view.queryByTestId('trends.sky.ring')).toBeNull();
    expect(key('ArrowLeft')).toHaveBeenCalled();
    expect(view.getByTestId('trends.sky.canvas').props['aria-valuetext']).toBe('The flooded hall, day 12, dream.type.symbolic');
    expect(view.getByTestId('trends.sky.ring')).toBeTruthy();
    // Other keys keep their own meaning, Tab first.
    expect(key('Tab')).not.toHaveBeenCalled();
    key('Enter');

    expect(onOpenDream).toHaveBeenCalledWith(older);
  });
});

describe('TrendsSky under a finger', () => {
  it('opens the star a tap lands on, not the one a slide ends or comes back on', () => {
    const onOpenDream = jest.fn();
    const view = renderView({ onOpenDream });
    fireEvent(view.getByTestId('trends.sky.canvas'), 'layout', { nativeEvent: { layout: { width: 300, height: 280 } } });
    const stars = view.getByTestId('trends.sky.stars');
    // The page point is where the finger is on screen; the location is inside the sky.
    const touch = (x: number, y: number) => ({ nativeEvent: { pageX: x + 16, pageY: y + 400, locationX: x, locationY: y } });

    // Slid from an empty corner of the sky to the newer star, then lifted there.
    fireEvent(stars, 'pressIn', touch(40, 40));
    fireEvent.press(stars, touch(226, 162));
    expect(onOpenDream).not.toHaveBeenCalled();

    // Slid away from the older star and back onto it before lifting: still a slide.
    fireEvent(stars, 'pressIn', touch(97, 116));
    fireEvent(stars, 'pressMove', touch(160, 116));
    fireEvent(stars, 'pressMove', touch(99, 117));
    fireEvent.press(stars, touch(99, 117));
    expect(onOpenDream).not.toHaveBeenCalled();

    // Tapped on the older star, with the small wobble of a real finger.
    fireEvent(stars, 'pressIn', touch(97, 116));
    fireEvent(stars, 'pressMove', touch(99, 117));
    fireEvent.press(stars, touch(100, 118));
    expect(onOpenDream).toHaveBeenCalledTimes(1);
    expect(onOpenDream).toHaveBeenCalledWith(older);
  });
});

const symbol = (key: string, name: string): SkyConstellation['symbol'] => ({
  linkKey: `d:${key}`, kind: 'dictionary', name, appearances: [], confirmed: false, companions: [{ linkKey: 'd:cat', count: 2 }],
});
const first = dream(12, 'The flooded hall');
const second = { ...dream(14, 'The tide'), emotions: [{ name: 'fear', insight: '' }] };
const third = { ...dream(15, 'The key'), emotions: [{ name: 'afraid', insight: '' }] };
const linked: DreamSky = {
  ...sky,
  stars: [
    { dream: first, x: 0.3, y: 0.4, analyzed: true, fullMoon: true },
    { dream: second, x: 0.6, y: 0.2, analyzed: true, fullMoon: false },
    { dream: third, x: 0.8, y: 0.7, analyzed: true, fullMoon: false },
  ],
  constellations: [
    { symbol: symbol('water', 'Water'), stars: [0, 1, 2] },
    { symbol: symbol('door', 'Door'), stars: [1, 2] },
  ],
  total: 3,
  nights: Array.from({ length: 7 }, (_, i) => ({ x: (i + 0.5) / 7, dreamt: [2, 4, 5].includes(i) })),
};
const hidden = { includeHiddenElements: true };

// The marks of the sky are explained under it, only those it holds, and the unread
// dreams' mark leads to them in the journal.
describe('TrendsSky legend', () => {
  it('names only the marks the sky holds, and opens the unread dreams', () => {
    const onOpenUnanalyzed = jest.fn();
    const view = renderView({ onOpenUnanalyzed });
    fireEvent(view.getByTestId('trends.sky.canvas'), 'layout', { nativeEvent: { layout: { width: 300, height: 280 } } });

    expect(view.getByTestId('trends.sky.legend.analyzed', hidden)).toBeTruthy();
    expect(view.queryByTestId('trends.sky.legend.fullMoon', hidden)).toBeNull();
    // No rail for this sky: nothing to say about empty nights.
    expect(view.queryByTestId('trends.sky.legend.emptyNight', hidden)).toBeNull();
    const toAnalyze = view.getByTestId('trends.sky.legend.toAnalyze');
    expect(toAnalyze.props.accessibilityLabel).toBe('trends.returns.to_analyze_label_one count=1');
    fireEvent.press(toAnalyze);
    expect(onOpenUnanalyzed).toHaveBeenCalledTimes(1);
  });

  it('explains the full moon ring and the empty nights once the rail is drawn, and no unread dream', () => {
    const view = renderView({ sky: linked });
    expect(view.queryByTestId('trends.sky.legend.emptyNight', hidden)).toBeNull();
    fireEvent(view.getByTestId('trends.sky.canvas'), 'layout', { nativeEvent: { layout: { width: 300, height: 280 } } });

    expect(view.getByTestId('trends.sky.rail', hidden)).toBeTruthy();
    expect(view.getByTestId('trends.sky.legend.fullMoon', hidden)).toBeTruthy();
    expect(view.getByTestId('trends.sky.legend.emptyNight', hidden)).toBeTruthy();
    expect(view.queryByTestId('trends.sky.legend.toAnalyze')).toBeNull();
  });
});

// Choosing a constellation tells its story and leads to its symbol's page.
describe('TrendsSky story', () => {
  it('tells the chosen constellation and opens its symbol', () => {
    const onOpenSymbol = jest.fn();
    const view = renderView({ sky: linked, onOpenSymbol, nameOfSymbol: (key) => (key === 'd:cat' ? 'Cat' : undefined) });
    const caption = () => view.getByTestId('trends.sky.caption', hidden);

    // The constellation that returns most leads, told with its companion and shared emotion.
    expect(caption().props.accessibilityLabel).toBe([
      'trends.sky.story.span symbol=Water count=3 first=day 12 last=day 15',
      'trends.sky.story.companion companion=Cat',
      'trends.sky.story.emotion emotion=stats.emotion.family.fear',
    ].join(' '));
    // The screen reader hears the story; the eye also reads the touch hint.
    expect(caption().props.children).toContain('trends.sky.hint');
    fireEvent.press(view.getByTestId('trends.sky.story.open'));
    expect(onOpenSymbol).toHaveBeenLastCalledWith('d:water');

    fireEvent.press(view.getByTestId('trends.sky.constellation.d.door'));
    expect(caption().props.accessibilityLabel).toContain('symbol=Door count=2 first=day 14 last=day 15');
    fireEvent.press(view.getByTestId('trends.sky.story.open'));
    expect(onOpenSymbol).toHaveBeenLastCalledWith('d:door');

    // Chosen again, it lets go: every constellation alike, no story and no link.
    fireEvent.press(view.getByTestId('trends.sky.constellation.d.door'));
    expect(caption().props.accessibilityLabel).toBeUndefined();
    expect(view.queryByTestId('trends.sky.story.open')).toBeNull();
  });

  it('promises constellations while none has formed', () => {
    const view = renderView();
    expect(view.getByTestId('trends.sky.caption').props.accessibilityLabel).toBe('trends.sky.waiting');
    expect(view.queryByTestId('trends.sky.story.open')).toBeNull();
  });
});

const layout = (view: ReturnType<typeof renderView>) =>
  fireEvent(view.getByTestId('trends.sky.canvas'), 'layout', { nativeEvent: { layout: { width: 300, height: 280 } } });
const touch = (x: number, y: number) => ({ nativeEvent: { pageX: x + 16, pageY: y + 400, locationX: x, locationY: y } });
const tap = (view: ReturnType<typeof renderView>, x: number, y: number) => {
  const stars = view.getByTestId('trends.sky.stars');
  fireEvent(stars, 'pressIn', touch(x, y));
  fireEvent.press(stars, touch(x, y));
};

describe('the first lights and a visit from the journal', () => {
  it.each([false, true])('keeps the first unanalyzed, unthemed dream immediately tappable (reduced = %s)', (reduced: boolean) => {
    const lone: DreamSky = { ...sky, stars: [sky.stars[1]], total: 1 };
    const onOpenDream = jest.fn();
    const view = renderView({ sky: lone, firstDream: true, firstNights: true, focusIndex: 0, onOpenDream, reduced });
    layout(view);
    expect(view.getByText('trends.sky.first')).toBeTruthy();
    expect(view.getByText('trends.sky.first_hint')).toBeTruthy();
    expect(view.getByTestId('trends.sky.arrival', hidden)).toBeTruthy();
    expect(view.getByTestId('trends.sky.ring', hidden)).toBeTruthy();
    expect(view.queryByTestId('trends.sky.axis', hidden)).toBeNull();
    expect(onOpenDream).not.toHaveBeenCalled();
    tap(view, 150, 280 * 0.43);
    expect(onOpenDream).toHaveBeenCalledWith(newer);
  });

  it('requests immediate framing of the selected light just once with reduced motion', () => {
    const bringIntoView = jest.fn();
    const view = renderView({ firstNights: true, focusIndex: 1, reduced: true, bringIntoView });
    layout(view);
    expect(bringIntoView).toHaveBeenCalledWith(expect.anything(), expect.any(Function), 280 * 0.29);
    layout(view);
    expect(bringIntoView).toHaveBeenCalledTimes(1);
  });

  it('names the two stories and follows the selected constellation at a shared star', () => {
    const fourth = dream(16, 'Night garden');
    const crossing: DreamSky = {
      ...linked, total: 4, stars: [...linked.stars, { ...linked.stars[2], dream: fourth }],
      constellations: [linked.constellations[0], { symbol: symbol('moon', 'Moon'), stars: [2, 3] }],
    };
    const onReadTogether = jest.fn();
    const view = renderView({ sky: crossing, focusIndex: 2, onReadTogether,
      pair: { stars: [2, 3], reason: 'symbol', label: 'Moon' } });
    expect(view.getByTestId('trends.sky.caption', hidden).props.accessibilityLabel).toContain('symbol=Water count=3');
    expect(view.getByText('trends.sky.pair.symbol symbol=Water')).toBeTruthy();
    expect(view.getByText('The tide')).toBeTruthy();
    const read = () => view.getByTestId('trends.sky.pair.read');
    expect(read().props.accessibilityLabel).toContain('The tide, day 14, stats.emotion.family.fear, dream.type.symbolic, The key, day 15');
    fireEvent.press(read());
    expect(onReadTogether).toHaveBeenLastCalledWith(second, third);
    fireEvent.press(view.getByTestId('trends.sky.constellation.d.moon'));
    expect(read().props.accessibilityLabel).toContain('The key, day 15, stats.emotion.family.fear, dream.type.symbolic, Night garden, day 16');
    fireEvent.press(read());
    expect(onReadTogether).toHaveBeenLastCalledWith(third, fourth);
    view.rerender(screenFor({ sky: crossing, focusIndex: 0, onReadTogether }));
    fireEvent.press(view.getByTestId('trends.sky.constellation.d.water'));
    fireEvent.press(read());
    expect(onReadTogether).toHaveBeenLastCalledWith(first, second);
  });

  it('starts on the requested older entry and steps to its neighbour with the same timestamp', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const a = { ...older, remoteId: 7 };
    const b = { ...older, remoteId: 8, title: 'The other dream' };
    const onOpenDream = jest.fn();
    const view = renderView({
      sky: { ...sky, stars: [{ ...sky.stars[0], dream: a }, { ...sky.stars[1], dream: b }] },
      firstNights: true, focusIndex: 0, onOpenDream,
    });
    layout(view);
    fireEvent.press(view.getByTestId('trends.sky.focus'));
    expect(onOpenDream).toHaveBeenLastCalledWith(a);
    fireEvent(view.getByTestId('trends.sky.canvas'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    fireEvent(view.getByTestId('trends.sky.canvas'), 'accessibilityTap');
    expect(onOpenDream).toHaveBeenLastCalledWith(b);
  });

  it('hides the suggestion and its thread together and only opens both texts when requested', () => {
    const onReadTogether = jest.fn();
    const view = renderView({ firstNights: true, focusIndex: 1, reduced: true, onReadTogether,
      pair: { stars: [0, 1], reason: 'word', label: 'House' } });
    layout(view);
    expect(view.getByTestId('trends.sky.pair.thread', hidden)).toBeTruthy();
    expect(view.getByText('trends.sky.pair.word word=House')).toBeTruthy();
    fireEvent.press(view.getByTestId('trends.sky.pair.toggle'));
    expect(view.queryByTestId('trends.sky.pair.thread', hidden)).toBeNull();
    expect(view.queryByTestId('trends.sky.pair.read')).toBeNull();
    expect(onReadTogether).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId('trends.sky.pair.toggle'));
    fireEvent.press(view.getByTestId('trends.sky.pair.read'));
    expect(onReadTogether).toHaveBeenCalledWith(older, newer);
  });
});

// Until a dream is noted today, the sky keeps today's place for the star to come: a reason
// to come back each morning, and a way to note tonight's dream, for a finger and a screen reader.
describe('TrendsSky next star', () => {
  // On a 300 px sky the stars run from 22 to 278: today's place is at 0.95, at 40% of the height.
  const next = { x: 22 + 0.95 * 256, y: 26 + 0.4 * 228 };
  const near = dream(13, 'The near one');
  const waiting: DreamSky = {
    ...sky,
    stars: [
      { dream: older, x: 0.2, y: 0.8, analyzed: true, fullMoon: false },
      // 24 px left of today's place: near enough to compete for a tap, too far to be moved.
      { dream: near, x: (next.x - 24 - 22) / 256, y: 0.4, analyzed: true, fullMoon: false },
    ],
    todayNoted: false,
    todayX: 0.95,
  };

  it('shows the empty star and its legend button only while today has no dream', () => {
    const noted = renderView();
    layout(noted);
    expect(noted.queryByTestId('trends.sky.next', hidden)).toBeNull();
    expect(noted.queryByTestId('trends.sky.legend.next')).toBeNull();

    const view = renderView({ sky: waiting });
    layout(view);
    expect(view.getByTestId('trends.sky.next', hidden)).toBeTruthy();
    expect(view.getByText('trends.sky.next.caption', hidden)).toBeTruthy();
    // Not one of the dreams a screen reader steps through.
    expect(view.getByTestId('trends.sky.canvas').props.accessibilityLabel).toBe('trends.sky.label count=2');
  });

  it('breathes only while the star is in sight, on the screen in front', () => {
    const breath = (view: ReturnType<typeof renderView>) =>
      StyleSheet.flatten(view.getByTestId('trends.sky.next.star', hidden).props.style);
    mockInView = true;
    const view = renderView({ sky: waiting });
    layout(view);
    const breathing = breath(view);
    expect(breathing.animationIterationCount).toBe('infinite');
    // Said in full: in a browser, a style that names no play state leaves a paused star paused.
    expect(breathing.animationPlayState).toBe('running');

    // Behind another tab or under a page, it is held where it was rather than started again.
    view.rerender(screenFor({ sky: waiting, onScreen: false }));
    expect(breath(view)).toEqual({ ...breathing, animationPlayState: 'paused' });

    // Scrolled away, likewise.
    mockInView = false;
    view.rerender(screenFor({ sky: waiting, onScreen: true }));
    expect(breath(view)).toEqual({ ...breathing, animationPlayState: 'paused' });
  });

  it('starts tonight\'s dream from its place, while a nearer real star still opens its dream', () => {
    const onCaptureDream = jest.fn();
    const onOpenDream = jest.fn();
    const view = renderView({ sky: waiting, onCaptureDream, onOpenDream });
    layout(view);

    tap(view, next.x - 2, next.y + 3);
    expect(onCaptureDream).toHaveBeenCalledTimes(1);
    expect(onOpenDream).not.toHaveBeenCalled();

    // Between the two, nearer the real star: the star wins.
    tap(view, next.x - 18, next.y);
    expect(onOpenDream).toHaveBeenCalledWith(near);
    expect(onCaptureDream).toHaveBeenCalledTimes(1);
  });

  it('shows its caption only once measured, at a height where no dream\'s star shines through it', () => {
    const onCaptureDream = jest.fn();
    const view = renderView({ sky: waiting, onCaptureDream });
    layout(view);
    const caption = () => StyleSheet.flatten(view.getByTestId('trends.sky.next.caption', hidden).props.style);
    expect(caption().opacity).toBe(0);

    // The near star sits where the caption would read: the empty star waits at another height.
    const size = { width: 120, height: 18 };
    fireEvent(view.getByTestId('trends.sky.next.caption', hidden), 'layout', { nativeEvent: { layout: size } });
    const { left, top, opacity } = caption();
    expect(opacity).toBeUndefined();
    const { placed } = placeStars(waiting, 300, true, false);
    for (const star of placed) {
      const x = star.x - Math.min(left + size.width, Math.max(left, star.x));
      const y = star.y - Math.min(top + size.height, Math.max(top, star.y));
      expect(Math.hypot(x, y)).toBeGreaterThan(star.radius);
    }
    // A finger finds it where it is now drawn.
    const { next: settled } = settleNext(placeStars(waiting, 300, true, false).next!, placed, size, 300);
    tap(view, settled.x, settled.y);
    expect(onCaptureDream).toHaveBeenCalledTimes(1);
  });

  it('moves neither the empty star nor the dreams while the caption reads whole', () => {
    const alone: DreamSky = { ...waiting, stars: [waiting.stars[0]!] };
    const { placed, next: star } = placeStars(alone, 300, true, false);
    const settled = settleNext(star!, placed, { width: 120, height: 18 }, 300);
    expect(settled.next).toBe(star);
    expect(settled.caption!.left + 120).toBeLessThan(star!.x);
  });

  it('keeps the empty star without its caption when no height is free', () => {
    const crowd = Array.from({ length: 12 * 9 }, (_, index) => ({
      dream: older, x: (index % 12) * 26, y: Math.floor(index / 12) * 32, analyzed: true, radius: 9, fullMoon: false,
    }));
    const star = { x: 270, y: 110, radius: 9 };
    expect(settleNext(star, crowd, { width: 120, height: 18 }, 300)).toEqual({ next: star, caption: null });
  });

  it('lets a screen reader note tonight\'s dream through the legend', () => {
    const onCaptureDream = jest.fn();
    const view = renderView({ sky: waiting, onCaptureDream });

    const button = view.getByTestId('trends.sky.legend.next');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('trends.sky.legend.next_label');
    fireEvent.press(button);
    expect(onCaptureDream).toHaveBeenCalledTimes(1);
  });
});

// A dream noted while Tendances stays open in its tab lights its star once on the way back;
// nothing lights when the sky first appears, or under reduced motion.
describe('TrendsSky birth of a star', () => {
  const later = dream(15, 'The new one');
  const grown: DreamSky = {
    ...sky,
    stars: [...sky.stars, { dream: later, x: 0.9, y: 0.3, analyzed: false, fullMoon: false }],
  };
  const props = (overrides: SkyProps = {}) => (
    <TrendsSky sky={sky} lit reduced={false} t={t} formatNumber={String} formatDate={formatDate}
      onOpenDream={jest.fn()} onOpenUnanalyzed={jest.fn()} onOpenSymbol={jest.fn()} nameOfSymbol={() => undefined}
      onCaptureDream={jest.fn()} {...overrides} />
  );

  it('lights the new star once, with one haptic, and not on the first sight', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.useFakeTimers();
    const haptic = jest.mocked(Haptics.notificationAsync);
    haptic.mockClear();
    const view = render(props());
    layout(view as ReturnType<typeof renderView>);
    expect(view.queryByTestId('trends.sky.ignition', hidden)).toBeNull();

    // Noted while the screen was behind another: it waits until the sky is in front again.
    view.rerender(props({ sky: grown, onScreen: false }));
    expect(view.queryByTestId('trends.sky.ignition', hidden)).toBeNull();
    view.rerender(props({ sky: grown }));
    expect(view.getByTestId('trends.sky.ignition', hidden)).toBeTruthy();
    expect(haptic).toHaveBeenCalledTimes(1);

    view.rerender(props({ sky: grown }));
    act(() => { jest.advanceTimersByTime(2000); });
    expect(view.queryByTestId('trends.sky.ignition', hidden)).toBeNull();
    expect(haptic).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('stays still under reduced motion', () => {
    const view = render(props({ reduced: true }));
    layout(view as ReturnType<typeof renderView>);
    view.rerender(props({ sky: grown, reduced: true }));
    expect(view.queryByTestId('trends.sky.ignition', hidden)).toBeNull();
  });
});

// The sky leads to the letter of the latest full moon it spans, and marks its full moons
// on the rail: the ring in the legend is explained even when no star wears one.
describe('TrendsSky full moon letter', () => {
  const moonAt = new Date(2026, 9, 13, 5).getTime();
  const moonlit: DreamSky = { ...sky, fullMoons: [{ at: moonAt, x: 3.5 / 7 }] };

  it('offers the letter of the full moon the sky spans and opens that one', () => {
    const onOpenMoonLetter = jest.fn();
    const view = renderView({ sky: moonlit, onOpenMoonLetter });
    layout(view);

    const link = view.getByTestId('trends.sky.moon_letter');
    expect(link.props.accessibilityRole).toBe('button');
    expect(view.getByText('trends.sky.moon_letter date=day 13')).toBeTruthy();
    fireEvent.press(link);
    expect(onOpenMoonLetter).toHaveBeenCalledWith(moonAt);

    expect(view.getByTestId('trends.sky.moons', hidden)).toBeTruthy();
    expect(view.getByTestId('trends.sky.legend.fullMoon', hidden)).toBeTruthy();
  });

  it('offers no letter without a full moon in the sky, or where letters are not kept', () => {
    expect(renderView({ onOpenMoonLetter: jest.fn() }).queryByTestId('trends.sky.moon_letter')).toBeNull();
    expect(renderView({ sky: moonlit }).queryByTestId('trends.sky.moon_letter')).toBeNull();
  });
});

/** The stars the sky draws now: each analyzed star wears one corona. */
const coronas = (view: ReturnType<typeof renderView>) => view.UNSAFE_root
  .findAll((node) => node.type === Circle && node.props.testID === 'trends.sky.corona').length;
const allAnalyzed: DreamSky = { ...linked, stars: linked.stars.map((star) => ({ ...star, fullMoon: false })), todayNoted: false, todayX: 0.95 };

// « Rejouer » replays the period on the sky: the dreamer watches their nights light up in
// order, and can stop it at any time. « Partager mon ciel » sends the sky as a poster.
describe('TrendsSky replay', () => {
  it('offers replay and share under the sky, but no replay under reduced motion or with one star', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const view = renderView({ sky: allAnalyzed, period: '8 nov. – 7 déc.' });
    expect(view.getByTestId('trends.sky.replay').props.accessibilityLabel).toBe('trends.sky.replay.label');
    expect(view.getByTestId('trends.sky.share').props.accessibilityLabel).toBe('trends.sky.share.label');

    expect(renderView({ sky: allAnalyzed, period: 'p', reduced: true }).queryByTestId('trends.sky.replay')).toBeNull();
    const lone: DreamSky = { ...sky, stars: [sky.stars[0]], total: 1 };
    expect(renderView({ sky: lone, period: 'p' }).queryByTestId('trends.sky.replay')).toBeNull();
  });

  it('clears the sky, lights the stars one after another, then draws it whole again', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.useFakeTimers();
    const prepare = jest.spyOn(crystalPaths, 'prepareCrystalPaths');
    const view = renderView({ sky: allAnalyzed });
    layout(view);
    expect(coronas(view)).toBe(3);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('trends.sky.next', hidden)).toBeTruthy();

    fireEvent.press(view.getByTestId('trends.sky.replay'));
    // The button now stops it; the sky and today's place are cleared.
    expect(view.getByText('trends.sky.replay.stop')).toBeTruthy();
    expect(coronas(view)).toBe(0);
    expect(view.queryByTestId('trends.sky.next', hidden)).toBeNull();

    const { steps } = planSkyReplay(allAnalyzed.stars, allAnalyzed.nights);
    const before = { ...mockRenders };
    expect(before.painting * before.medallion).toBeGreaterThan(0);
    act(() => { jest.advanceTimersByTime(steps[0].at); });
    expect(coronas(view)).toBe(1);
    // A step redraws the stars only: not the sky's painting, not the constellation chips.
    expect(mockRenders).toEqual(before);
    expect(view.getByTestId('trends.sky.spark', hidden)).toBeTruthy();
    act(() => { jest.advanceTimersByTime(steps[1].at - steps[0].at); });
    expect(coronas(view)).toBe(2);
    act(() => { jest.advanceTimersByTime(steps[2].at - steps[1].at); });
    expect(coronas(view)).toBe(3);
    act(() => { jest.advanceTimersByTime(1000); });

    // Over by itself: the button replays again, and today's place is back.
    expect(prepare).toHaveBeenCalledTimes(1);
    prepare.mockRestore();
    expect(view.getByText('trends.sky.replay.start')).toBeTruthy();
    expect(view.getByTestId('trends.sky.next', hidden)).toBeTruthy();
    jest.useRealTimers();
  });

  it('stops at once from its button or a chosen constellation, the sky drawn whole', () => {
    jest.useFakeTimers();
    const view = renderView({ sky: allAnalyzed });
    layout(view);
    fireEvent.press(view.getByTestId('trends.sky.replay'));
    fireEvent.press(view.getByTestId('trends.sky.replay'));
    expect(coronas(view)).toBe(3);
    expect(view.getByText('trends.sky.replay.start')).toBeTruthy();

    fireEvent.press(view.getByTestId('trends.sky.replay'));
    fireEvent.press(view.getByTestId('trends.sky.constellation.d.door'));
    expect(coronas(view)).toBe(3);
    expect(view.getByText('trends.sky.replay.start')).toBeTruthy();
    jest.useRealTimers();
  });

  it('asks the screen to bring the sky into sight before it starts', () => {
    let ready: (() => void) | undefined;
    const bringIntoView = jest.fn((_canvas: unknown, then: () => void) => { ready = then; });
    const view = renderView({ sky: allAnalyzed, bringIntoView });
    layout(view);
    fireEvent.press(view.getByTestId('trends.sky.replay'));
    expect(bringIntoView).toHaveBeenCalledTimes(1);
    expect(view.getByText('trends.sky.replay.start')).toBeTruthy();
    act(() => ready?.());
    expect(view.getByText('trends.sky.replay.stop')).toBeTruthy();
  });
});

describe('TrendsSky share', () => {
  it('draws the poster off screen, shows its loading state, and shares it once', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.useFakeTimers();
    const share = jest.mocked(shareViewImage);
    share.mockClear();
    const view = renderView({ sky: allAnalyzed, period: '8 nov. – 7 déc.' });

    fireEvent.press(view.getByTestId('trends.sky.share'));
    fireEvent.press(view.getByTestId('trends.sky.share'));
    expect(view.getByTestId('trends.sky.share.loading')).toBeTruthy();
    expect(view.getByTestId('trends.sky.poster', hidden)).toBeTruthy();
    expect(share).not.toHaveBeenCalled();

    // Its painting and logo never report in a test: the poster is captured once waited for.
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][1]).toMatchObject({ width: 1080, height: 1920, format: 'png' });
    expect(view.queryByTestId('trends.sky.share.loading')).toBeNull();
    expect(view.queryByTestId('trends.sky.poster', hidden)).toBeNull();
    jest.useRealTimers();
  });

  it('offers no share on the web, where the app shares no picture', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(renderView({ sky: allAnalyzed, period: 'p' }).queryByTestId('trends.sky.share')).toBeNull();
  });
});

// The poster tells the period and its counts, never a dream's title, and has no star to come.
describe('TrendsSkyPoster', () => {
  it('leaves personal symbol names off the shareable poster', () => {
    const privateSky: DreamSky = { ...sky, constellations: [{
      symbol: { ...symbol('home', 'Private address'), kind: 'personal' }, stars: [0, 1],
    }] };
    const view = render(<TrendsSkyPoster sky={privateSky} period="p" t={t} formatNumber={String} />);
    expect(view.queryByText('Private address', hidden)).toBeNull();
  });
  it('shows the period, the title, the counts and the constellations, and no star to come', () => {
    const view = render(<TrendsSkyPoster sky={allAnalyzed} period="8 nov. – 7 déc." t={t} formatNumber={String} />);
    expect(view.getByText('8 nov. – 7 déc.', hidden)).toBeTruthy();
    expect(view.getByText('trends.sky.poster.title', hidden)).toBeTruthy();
    expect(view.getByTestId('trends.sky.poster.stats', hidden).props.children)
      .toBe('trends.sky.poster.dreams count=3 · trends.sky.poster.constellations count=2');
    expect(view.getByText('Water', hidden)).toBeTruthy();
    expect(view.queryByTestId('trends.sky.next', hidden)).toBeNull();
    expect(view.queryByText('The flooded hall', hidden)).toBeNull();
  });

  it('counts only the displayed dream on the second poster of 366 dreams', () => {
    const lone: DreamSky = { ...sky, stars: [sky.stars[0]], page: 1, total: 366 };
    const view = render(<TrendsSkyPoster sky={lone} period="p" t={t} formatNumber={String} />);
    expect(view.getByTestId('trends.sky.poster.stats', hidden).props.children).toBe('trends.sky.poster.dreams_one count=1');
  });
});

// Lenses read the sky by the emotions or the kinds of its dreams: a chip chosen lights its
// dreams' stars and dims the others, and the story under it tells that facet instead.
describe('TrendsSky lenses', () => {
  const unread = dream(16, 'Not read yet');
  const lensed: DreamSky = {
    ...linked,
    stars: [
      { dream: { ...first, emotions: [{ name: 'joy', insight: '' }] }, x: 0.3, y: 0.4, analyzed: true, fullMoon: false },
      { dream: { ...second, dreamType: 'Nightmare' }, x: 0.6, y: 0.2, analyzed: true, fullMoon: false },
      { dream: { ...third, dreamType: 'Nightmare' }, x: 0.8, y: 0.7, analyzed: true, fullMoon: false },
      { dream: { ...unread, emotions: [{ name: 'fear', insight: '' }] }, x: 0.9, y: 0.9, analyzed: false, fullMoon: false },
    ],
    total: 4,
  };
  /** Analyzed stars wear a corona: counted in one of the two batched groups. */
  const coronasIn = (view: ReturnType<typeof renderView>, group: 'bright' | 'dimmed') => {
    const layer = view.queryByTestId(`trends.sky.stars.${group}`, hidden);
    return layer ? layer.findAll((node) => node.type === Circle && node.props.testID === 'trends.sky.corona').length : 0;
  };
  const halos = (view: ReturnType<typeof renderView>) => view.UNSAFE_root
    .findAll((node) => node.type === Circle && node.props.testID === 'trends.sky.halo').length;
  // A memo component's node is its inner function: the threads' opacity as each layer is given it.
  const threads = (view: ReturnType<typeof renderView>) => view.UNSAFE_root
    .findAll((node) => node.type === (ConstellationLayer as unknown as { type: unknown }).type).map((layer) => layer.props.opacity);
  const caption = (view: ReturnType<typeof renderView>) => view.getByTestId('trends.sky.caption', hidden).props.accessibilityLabel;

  it('opens on Symbols, as the sky was drawn before lenses, inside a radio group', () => {
    const view = renderView({ sky: lensed });
    layout(view);
    const symbols = view.getByTestId('trends.sky.lens.symbols');
    expect(symbols.props.accessibilityRole).toBe('radio');
    expect(symbols.props.accessibilityState).toMatchObject({ checked: true });
    expect(view.getByTestId('trends.sky.lens.emotions').props.accessibilityState).toMatchObject({ checked: false });
    expect(view.getByTestId('trends.sky.constellation.d.water')).toBeTruthy();
    expect(threads(view)).toEqual([1, 0.16]);
    expect(coronasIn(view, 'bright')).toBe(3);
    expect(view.getByTestId('trends.sky.silver', hidden)).toBeTruthy();
    expect(view.queryByTestId('trends.sky.stars.dimmed', hidden)).toBeNull();
    expect(halos(view)).toBe(0);
  });

  it('lights the dreams of the chosen emotion, dims the rest without threads, and tells it', () => {
    const view = renderView({ sky: lensed });
    layout(view);
    fireEvent.press(view.getByTestId('trends.sky.lens.emotions'));

    expect(view.queryByTestId('trends.sky.constellation.d.water')).toBeNull();
    expect(threads(view)).toEqual([0, 0]);
    // Fear in two analyzed dreams leads joy; the unread dream's fear is not counted.
    expect(view.getByTestId('trends.sky.emotion.fear').props.accessibilityLabel)
      .toBe('trends.sky.facet.label label=stats.emotion.family.fear count=2');
    expect(view.getByTestId('trends.sky.emotion.joy').props.accessibilityLabel)
      .toBe('trends.sky.facet.label_one label=stats.emotion.family.joy count=1');
    expect(coronasIn(view, 'bright')).toBe(2);
    expect(coronasIn(view, 'dimmed')).toBe(1);
    expect(halos(view)).toBe(2);
    expect(caption(view)).toBe('trends.sky.facet.span label=stats.emotion.family.fear count=2 total=3 first=day 14 last=day 15');
    // No journal filter by emotion: no link, while the touch hint stays.
    expect(view.queryByTestId('trends.sky.facet.open')).toBeNull();
    expect(view.getByTestId('trends.sky.caption', hidden).props.children).toContain('trends.sky.hint');

    fireEvent.press(view.getByTestId('trends.sky.emotion.joy'));
    expect(coronasIn(view, 'bright')).toBe(1);
    expect(caption(view)).toBe('trends.sky.facet.one label=stats.emotion.family.joy total=3 date=day 12');

    // Chosen again, it lets go: every star drawn as usual, no story.
    fireEvent.press(view.getByTestId('trends.sky.emotion.joy'));
    expect(coronasIn(view, 'bright')).toBe(3);
    expect(view.queryByTestId('trends.sky.stars.dimmed', hidden)).toBeNull();
    expect(halos(view)).toBe(0);
    expect(caption(view)).toBeUndefined();
  });

  it('still opens a dimmed star\'s dream under a finger', () => {
    const onOpenDream = jest.fn();
    const view = renderView({ sky: lensed, onOpenDream });
    layout(view);
    fireEvent.press(view.getByTestId('trends.sky.lens.emotions'));
    // The first star, joy only, is dimmed while fear is chosen.
    tap(view, 22 + 0.3 * 256, 26 + 0.4 * 228);
    expect(onOpenDream).toHaveBeenCalledWith(lensed.stars[0].dream);
  });

  it('leads from a chosen type to its dreams in the journal', () => {
    const onOpenType = jest.fn();
    const view = renderView({ sky: lensed, onOpenType });
    fireEvent.press(view.getByTestId('trends.sky.lens.types'));
    expect(caption(view)).toBe('trends.sky.facet.span label=dream.type.nightmare count=2 total=3 first=day 14 last=day 15');
    fireEvent.press(view.getByTestId('trends.sky.type.symbolic-dream'));
    fireEvent.press(view.getByTestId('trends.sky.facet.open'));
    expect(onOpenType).toHaveBeenCalledWith('Symbolic Dream');
  });

  it('explains an empty lens, and leaves it for Symbols when a new period has nothing for it either', () => {
    const quiet: DreamSky = { ...sky, stars: sky.stars.map((star) => ({ ...star, dream: { ...star.dream, dreamType: 'Unknown' as never } })) };
    const view = renderView({ sky: quiet });
    fireEvent.press(view.getByTestId('trends.sky.lens.emotions'));
    expect(view.queryByTestId('trends.sky.facets')).toBeNull();
    expect(caption(view)).toBe('trends.sky.facet.empty_emotions');
    fireEvent.press(view.getByTestId('trends.sky.lens.types'));
    expect(caption(view)).toBe('trends.sky.facet.empty_types');

    // Another period with types to show keeps the lens; one without returns to Symbols.
    const later = { start: quiet.start + 86400000 };
    view.rerender(<TrendsSky sky={{ ...lensed, ...later }} lit reduced={false} t={t} formatNumber={String} formatDate={formatDate}
      onOpenDream={jest.fn()} onOpenUnanalyzed={jest.fn()} onOpenSymbol={jest.fn()} nameOfSymbol={() => undefined} onCaptureDream={jest.fn()} />);
    expect(view.getByTestId('trends.sky.lens.types').props.accessibilityState).toMatchObject({ checked: true });
    view.rerender(<TrendsSky sky={{ ...quiet, start: quiet.start + 2 * 86400000 }} lit reduced={false} t={t} formatNumber={String}
      formatDate={formatDate} onOpenDream={jest.fn()} onOpenUnanalyzed={jest.fn()} onOpenSymbol={jest.fn()}
      nameOfSymbol={() => undefined} onCaptureDream={jest.fn()} />);
    expect(view.getByTestId('trends.sky.lens.symbols').props.accessibilityState).toMatchObject({ checked: true });
  });

  it('returns to Symbols when a replay starts', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const view = renderView({ sky: lensed });
    layout(view);
    fireEvent.press(view.getByTestId('trends.sky.lens.emotions'));
    fireEvent.press(view.getByTestId('trends.sky.replay'));
    expect(view.getByTestId('trends.sky.lens.symbols').props.accessibilityState).toMatchObject({ checked: true });
    expect(view.getByTestId('trends.sky.constellation.d.water')).toBeTruthy();
    expect(view.queryByTestId('trends.sky.stars.dimmed', hidden)).toBeNull();
  });

  it('changes only the stars\' light when a chip is chosen, not the sky\'s painting', () => {
    const view = renderView({ sky: lensed });
    layout(view);
    fireEvent.press(view.getByTestId('trends.sky.lens.emotions'));
    const painted = mockRenders.painting;
    fireEvent.press(view.getByTestId('trends.sky.emotion.joy'));
    fireEvent.press(view.getByTestId('trends.sky.emotion.fear'));
    expect(mockRenders.painting).toBe(painted);
  });
});
