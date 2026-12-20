/* @jest-environment jsdom */
import React from 'react';
import { Platform } from 'react-native';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { sanitizeMarkdown } from '@/apps/dreamer/core/ui/markdownSecurity';
import { BookProse } from '@/apps/dreamer/features/journal/ui/JournalBook';

// Native selection and the Markdown renderer are outside the web e2e journey: its stories
// are plain prose, read in a browser. These cases cover a story copied on a phone and a
// story written with Markdown.

jest.mock('react-native', () => {
  const React = require('react');
  const Platform = { OS: 'ios', select: (options: Record<string, unknown>) => options[Platform.OS] ?? options.default };
  const host = (tag: string) => function MockHost({ children, selectable }: { children?: React.ReactNode; selectable?: boolean }) {
    return React.createElement(tag, selectable ? { 'data-selectable': 'true' } : null, children);
  };
  return {
    Platform,
    Text: host('span'),
    View: host('div'),
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
  };
});
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }));
jest.mock('@/apps/dreamer/core/ui/MarkdownText', () => ({
  MarkdownText: ({ children }: { children: string }) => <div data-testid="markdown">{children}</div>,
}));
let mockMode = 'light';
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: mockMode }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({ text: { primary: '#1c1a24' }, accent: { text: '#7a3f1d' } }),
}));

afterEach(() => {
  cleanup();
  mockMode = 'light';
  Platform.OS = 'ios';
});

describe('BookProse', () => {
  it.each([
    ['ios', '« I was running through dark corridors.\n\nThen a door opened.'],
    ['android', '« I was running through dark corridors.\n\nThen a door opened.'],
    ['web', '« I was running through dark corridors.\n\nThen a door opened.'],
    ['web', 'Je marche sur le sable. Le mot <lune> apparaît dans le ciel.'],
    ['ios', 'J’étais dans la maison de ma grand-mère.'],
  ])('keeps every letter of a plain story in its selectable text on %s', (os: string, story: string) => {
    Platform.OS = os as typeof Platform.OS;
    const { container } = render(<BookProse text={story} />);

    expect(screen.queryByTestId('markdown')).toBeNull();
    const selectable = container.querySelectorAll('[data-selectable="true"]');
    expect(selectable).toHaveLength(1);
    expect(selectable[0].textContent).toBe(story);
  });

  it.each(['ios', 'android', 'web'])('keeps literal words and paragraphs selectable on %s in both themes', (os: string) => {
    Platform.OS = os as typeof Platform.OS;
    const story = 'Je marche sur le sable. Le mot <lune> apparaît dans le ciel.\n\n<soleil>\n\nJe me réveille.';
    for (const mode of ['light', 'dark']) {
      mockMode = mode;
      const { container, unmount } = render(<BookProse text={story} />);
      const selectable = container.querySelectorAll('[data-selectable="true"]');
      expect(selectable).toHaveLength(1);
      expect(selectable[0].textContent).toBe(story);
      unmount();
    }
  });

  it('keeps pasted HTML inert, including remote images and links', () => {
    const story = 'La <lune> <img src="https://example.com/pixel"> <a href="javascript:void(0)">brille</a>.';
    const { container } = render(<BookProse text={story} />);
    expect(container.querySelector('[data-selectable="true"]')?.textContent).toBe(story);
    expect(container.querySelector('img, a, script')).toBeNull();
  });

  it('leaves unsafe Markdown in a mixed story subject to the usual protections', () => {
    const story = '**<lune>** ![photo](https://example.com/pixel) [ouvrir](javascript:alert%281%29)';
    render(<BookProse text={story} />);
    expect(sanitizeMarkdown(screen.getByTestId('markdown').textContent ?? '')).toBe('**\\<lune>** photo ouvrir');
  });

  it('protects literal words alongside Markdown without changing code or autolinks', () => {
    const story = '**La <lune>** et `<lune>` sur <https://example.com>.';
    render(<BookProse text={story} />);
    expect(screen.getByTestId('markdown').textContent).toBe('**La \\<lune>** et `<lune>` sur <https://example.com>.');
  });

  it.each([
    ['a code span', 'Un mot `<lune>`.'],
    ['an autolink', 'See <https://example.com>.'],
    ['a reference link', 'See [the map][map].\n\n[map]: https://example.com'],
    ['a bare link', 'I read www.example.com in the dream.'],
    ['a table', 'Who | Where\n--- | ---\nme | the sea'],
    ['a thematic break', 'First part.\n\n***\n\nSecond part.'],
    ['an indented code block', 'Before.\n\n    a line of code'],
    ['an escaped character', 'A star \\* fell.'],
    ['a character reference', 'Salt &amp; pepper.'],
    ['a rare named reference', 'A caf&eacute; by the sea.'],
    ['a numeric reference', 'A caf&#233; by the sea.'],
  ])('sets a story with %s through the Markdown renderer', (_: string, story: string) => {
    render(<BookProse text={story} />);

    expect(screen.getByTestId('markdown').textContent).toBe(story);
  });
});
