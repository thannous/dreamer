import { extractReplyChoices } from '../replyChoices';

describe('extractReplyChoices', () => {
  it('names each item of a numbered list the reply asks about', () => {
    const reply = [
      'Here are a few angles worth exploring:',
      '1. **The green doors** — repeated thresholds you see but don’t open.',
      '2. *The numbering* — counting down can feel like measuring how far you’ve gone.',
      '3. The ferry — a departure that keeps being delayed.',
      'Which of these feels closest?',
    ].join('\n');
    expect(extractReplyChoices(reply)).toEqual(['The green doors', 'The numbering', 'The ferry']);
  });

  it('reads a name before a colon or a closing parenthesis numbering', () => {
    expect(extractReplyChoices('1) Les portes : des seuils\n2) Le ferry : un départ\nLaquelle ?'))
      .toEqual(['Les portes', 'Le ferry']);
  });

  it('offers nothing when the reply asks no question', () => {
    expect(extractReplyChoices('1. The doors — thresholds\n2. The ferry — a departure')).toEqual([]);
  });

  it('offers nothing for a single item, more than five, or an item without a short name', () => {
    expect(extractReplyChoices('1. The doors — thresholds\nWhich one?')).toEqual([]);
    const six = Array.from({ length: 6 }, (_, index) => `${index + 1}. Item ${index + 1}`).join('\n');
    expect(extractReplyChoices(`${six}\nWhich one?`)).toEqual([]);
    expect(extractReplyChoices(
      '1. A very long item that keeps going without any dash to end its name at all\n2. Short\nWhich?',
    )).toEqual([]);
  });

  it('offers nothing for plain prose', () => {
    expect(extractReplyChoices('The staircase reflects something you cannot reach yet. What do you feel?')).toEqual([]);
  });
});
