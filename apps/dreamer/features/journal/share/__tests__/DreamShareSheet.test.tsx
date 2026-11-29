/* @jest-environment jsdom */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, jest } from '@jest/globals';

import { DreamShareSheet } from '@/apps/dreamer/features/journal/share/DreamShareSheet';
import { TID } from '@/shared/platform/testIDs';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

jest.mock('react-native', () => {
  const React = require('react');
  return {
    Platform: { OS: 'ios' },
    Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    View: ({ children, accessibilityLabel, style, onLayout }: {
      children?: React.ReactNode; accessibilityLabel?: string; style?: { width?: number; height?: number }; onLayout?: any;
    }) => {
      // The preview reports where it starts; the unlabelled measured view holds the choices.
      if (onLayout) mockLayouts[accessibilityLabel ?? 'choices'] = onLayout;
      return <div aria-label={accessibilityLabel} data-size={accessibilityLabel ? `${style?.width}x${style?.height}` : undefined}>{children}</div>;
    },
  };
});

// What the sheet and the body measure, as a short window would.
let mockReportBodyRoom: ((room: number) => void) | undefined;
const mockLayouts: Record<string, (event: unknown) => void> = {};
jest.mock('@/shared/ui/StandardBottomSheet', () => ({
  StandardBottomSheet: ({ visible, title, children, actions, dismissBehavior, onBodyRoom }: any) => {
    mockReportBodyRoom = onBodyRoom;
    return visible ? (
      <section data-testid="share-sheet" data-dismiss={dismissBehavior}>
        <h1>{title}</h1>
        {children}
        <button data-testid={actions.primaryTestID} data-loading={String(Boolean(actions.primaryLoading))} onClick={actions.onPrimary}>
          {actions.primaryLabel}
        </button>
      </section>
    ) : null;
  },
}));

jest.mock('@/shared/ui/motion', () => ({
  PressableScale: ({ children, onPress, accessibilityRole, accessibilityState, accessibilityLabel }: any) => (
    <button role={accessibilityRole} aria-checked={accessibilityState?.checked} aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
}));

// The preview shows the very card that will be shared.
jest.mock('@/apps/dreamer/features/journal/share/DreamShareImage', () => ({
  DreamShareImage: ({ options, resolvedMedia, date }: any) => (
    <div data-testid="share-preview" data-options={JSON.stringify(options)} data-painting={resolvedMedia.imageUrl} data-date={date} />
  ),
}));

jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'dark' }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({ action: { primaryText: '#382D35' } }),
}));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const dream = {
  id: 1,
  title: 'Winged elephant',
  transcript: 'An elephant with wings carried my dog over the sea.',
  shareableQuote: 'The sea held its breath for us.',
  promptVersion: 'analysis-2026-10-15.poetic6',
} as DreamAnalysis;

function renderSheet(overrides: Partial<React.ComponentProps<typeof DreamShareSheet>> = {}) {
  const onShare = jest.fn();
  const props = {
    visible: true,
    onClose: jest.fn(),
    onShare,
    dream,
    date: 'Sunday 18 October 2026',
    painting: 'https://signed/image',
    paintingPending: false,
    sharing: false,
    capturing: false,
    ...overrides,
  };
  const view = render(<DreamShareSheet {...props} />);
  return { ...view, onShare, props };
}

const choice = (label: string) => screen.getByLabelText(label);
const previewOptions = () => JSON.parse(screen.getByTestId('share-preview').getAttribute('data-options') ?? '{}');

describe('DreamShareSheet', () => {
  it('first offers the illustration, the title, the date and the inspired line', () => {
    const { onShare } = renderSheet();
    expect(choice('journal.detail.share_sheet.painting').getAttribute('aria-checked')).toBe('true');
    expect(choice('journal.detail.share_sheet.name').getAttribute('aria-checked')).toBe('true');
    expect(choice('journal.detail.share_sheet.date').getAttribute('aria-checked')).toBe('true');
    expect(choice('journal.detail.share_sheet.text_quote').getAttribute('aria-checked')).toBe('true');
    expect(choice('journal.detail.share_sheet.text_story').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('share-preview').getAttribute('data-painting')).toBe('https://signed/image');
    fireEvent.click(screen.getByTestId(TID.Button.DreamShareCard));
    expect(onShare).toHaveBeenCalledWith({ painting: true, title: true, date: true, text: 'quote' });
  });

  it('shares exactly the card the preview shows after the dreamer changes it', () => {
    const { onShare } = renderSheet();
    fireEvent.click(choice('journal.detail.share_sheet.painting'));
    fireEvent.click(choice('journal.detail.share_sheet.date'));
    fireEvent.click(choice('journal.detail.share_sheet.text_story'));
    const card = { painting: false, title: true, date: false, text: 'story' };
    expect(previewOptions()).toEqual(card);
    expect(screen.getByTestId('share-preview').getAttribute('data-painting')).toBe('');
    fireEvent.click(screen.getByTestId(TID.Button.DreamShareCard));
    expect(onShare).toHaveBeenCalledWith(card);
  });

  it('offers only what the dream has', () => {
    const { onShare } = renderSheet({ dream: { id: 1, title: '', transcript: 'A door.' } as DreamAnalysis, painting: '' });
    expect(screen.queryByLabelText('journal.detail.share_sheet.painting')).toBeNull();
    expect(screen.queryByLabelText('journal.detail.share_sheet.name')).toBeNull();
    expect(screen.queryByLabelText('journal.detail.share_sheet.text_quote')).toBeNull();
    expect(choice('journal.detail.share_sheet.text_none').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByTestId(TID.Button.DreamShareCard));
    expect(onShare).toHaveBeenCalledWith({ painting: false, title: false, date: true, text: 'none' });
  });

  // An older reading kept an excerpt of the dreamer's own words as its line: offered, as its
  // page shows it, but never chosen for the dreamer.
  it.each([undefined, 'analysis-2026-09-17.1'])('offers an older reading\'s line without choosing it (%s)', (promptVersion?: string) => {
    const { onShare } = renderSheet({ dream: { ...dream, promptVersion } });
    expect(choice('journal.detail.share_sheet.text_quote').getAttribute('aria-checked')).toBe('false');
    expect(choice('journal.detail.share_sheet.text_none').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(choice('journal.detail.share_sheet.text_quote'));
    fireEvent.click(screen.getByTestId(TID.Button.DreamShareCard));
    expect(onShare).toHaveBeenCalledWith({ painting: true, title: true, date: true, text: 'quote' });
  });

  it('waits for an illustration still being signed only while it is on the card', () => {
    renderSheet({ painting: '', paintingPending: true });
    expect(screen.getByTestId(TID.Button.DreamShareCard).getAttribute('data-loading')).toBe('true');
    fireEvent.click(choice('journal.detail.share_sheet.painting'));
    expect(screen.getByTestId(TID.Button.DreamShareCard).getAttribute('data-loading')).toBe('false');
  });

  it('can be left while the card waits, not while it is captured and shared', () => {
    const { rerender, props } = renderSheet({ sharing: true });
    expect(screen.getByTestId('share-sheet').getAttribute('data-dismiss')).toBe('pan');
    rerender(<DreamShareSheet {...props} capturing />);
    expect(screen.getByTestId('share-sheet').getAttribute('data-dismiss')).toBe('none');
  });

  // On the folded iPhone Duo the sheet's content may take 556 points: less its 16 point margin,
  // the 8 above the body and the 72 point button, the body has 460. With 112 above the preview
  // and two rows of choices (160), the preview keeps 168 of its 270, never below 160.
  it('gives the choices the height they need above the button, out of the preview', () => {
    renderSheet();
    const previewSize = () => screen.getByLabelText('journal.detail.share_sheet.preview').getAttribute('data-size');
    const measure = (key: string, y: number, height: number) => act(() => mockLayouts[key]({ nativeEvent: { layout: { x: 0, y, width: 326, height } } }));
    expect(previewSize()).toBe('216x270');
    act(() => mockReportBodyRoom?.(460));
    measure('journal.detail.share_sheet.preview', 112, 270);
    expect(previewSize()).toBe('216x270');
    measure('choices', 402, 160);
    expect(previewSize()).toBe('134.4x168');
    // Measured again at its new size, the preview keeps it: nothing it measures depends on it.
    measure('journal.detail.share_sheet.preview', 112, 168);
    measure('choices', 300, 160);
    expect(previewSize()).toBe('134.4x168');
    act(() => mockReportBodyRoom?.(300));
    expect(previewSize()).toBe('128x160');
    act(() => mockReportBodyRoom?.(700));
    expect(previewSize()).toBe('216x270');
  });

  it('starts again from the first offer each time it opens', () => {
    const { rerender, props } = renderSheet();
    fireEvent.click(choice('journal.detail.share_sheet.name'));
    expect(previewOptions().title).toBe(false);
    rerender(<DreamShareSheet {...props} visible={false} />);
    rerender(<DreamShareSheet {...props} visible />);
    expect(previewOptions().title).toBe(true);
  });
});
