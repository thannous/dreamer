import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { CaptureDraftEditor } from '../CaptureDraftEditor';
import { parseCaptureEditableDraft } from '@/apps/dreamer/features/capture/draft/editableDraft';

jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'dark' }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({ getNoctaliaDesignTokens: () => ({
  text: { primary: '#fff', secondary: '#aaa' }, surface: { border: '#444' }, accent: { base: '#ddd' },
}) }));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));

it('exposes the narrative and answers as inputs but leaves each question read-only', async () => {
  const onChange = jest.fn();
  const onClose = jest.fn();
  const draft = parseCaptureEditableDraft('Une plage.\n\nQuestion : Quelle couleur ?\nRéponse : Noir.');
  const view = await render(<CaptureDraftEditor draft={draft} disabled={false} onChange={onChange} onClose={onClose} />);
  expect(view.getByText('Quelle couleur ?')).toBeTruthy();
  expect(view.queryByDisplayValue('Quelle couleur ?')).toBeNull();
  expect(view.getAllByTestId(/capture-adjust-section-/)).toHaveLength(2);
  await fireEvent.changeText(view.getByTestId('capture-adjust-section-1'), 'Gris.');
  expect(onChange).toHaveBeenCalledWith(1, 'Gris.');
  await fireEvent.press(view.getByTestId('capture-adjust-close'));
  expect(onClose).toHaveBeenCalledTimes(1);
  await view.rerender(<CaptureDraftEditor draft={draft} disabled onChange={onChange} onClose={onClose} />);
  expect(view.getByTestId('capture-adjust-section-1').props.editable).toBe(false);
});

it('lets each section grow only by what the dream has left, and never cuts a longer one', async () => {
  const draft = parseCaptureEditableDraft(`${'r'.repeat(19950)}\n\nQuestion : Quelle couleur ?\nRéponse : Noir.`);
  const total = draft.sections.reduce((sum, section) => sum + section.prefix.length + section.text.length, 0);
  const view = await render(<CaptureDraftEditor draft={draft} disabled={false} onChange={jest.fn()} onClose={jest.fn()} />);
  expect(view.getByTestId('capture-adjust-section-1').props.maxLength).toBe('Noir.'.length + 20000 - total);
  expect(view.getByTestId('capture-adjust-section-0').props.maxLength).toBe(draft.sections[0].text.length + 20000 - total);
  expect(view.getByTestId('dream-length-counter')).toBeTruthy();

  const long = parseCaptureEditableDraft(`${'r'.repeat(21000)}\n\nQuestion : Quelle couleur ?\nRéponse : Noir.`);
  await view.rerender(<CaptureDraftEditor draft={long} disabled={false} onChange={jest.fn()} onClose={jest.fn()} />);
  expect(view.getByTestId('capture-adjust-section-0').props.maxLength).toBe(long.sections[0].text.length);
  expect(view.getByTestId('capture-adjust-section-1').props.maxLength).toBe('Noir.'.length);
});
