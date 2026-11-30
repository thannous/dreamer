import { restoreUnsentChatText } from '../unsentText';

describe('chat draft recovery after consent withdrawal', () => {
  it('restores the exact text typed by the dreamer', () => {
    const composer = { restoreUnsentText: jest.fn() };
    restoreUnsentChatText(composer, 'Pourquoi cette porte bleue ?');
    expect(composer.restoreUnsentText).toHaveBeenCalledWith('Pourquoi cette porte bleue ?');
  });

  it('leaves the composer untouched when the send carried no composer text', () => {
    const composer = { restoreUnsentText: jest.fn() };
    restoreUnsentChatText(composer, undefined);
    expect(composer.restoreUnsentText).not.toHaveBeenCalled();
  });
});
