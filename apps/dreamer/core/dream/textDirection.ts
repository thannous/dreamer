import type { TextStyle } from 'react-native';

/** Hebrew, Arabic, Syriac, Thaana, N'Ko and their presentation forms. */
const RIGHT_TO_LEFT_LETTER = /[֐-ࣿיִ-﷿ﹰ-﻿]/u;
const FIRST_LETTER = /\p{L}/u;

/** A text reads right to left when its first letter does, as the Unicode bidi rule decides. */
export function isRightToLeftText(text: string | null | undefined): boolean {
  const letter = text ? FIRST_LETTER.exec(text)?.[0] : undefined;
  return Boolean(letter && RIGHT_TO_LEFT_LETTER.test(letter));
}

const RIGHT_TO_LEFT_STYLE: TextStyle = { textAlign: 'right', writingDirection: 'rtl' };

/**
 * What a user wrote (a dream's name, its words, its quote) keeps its own direction in a
 * left-to-right interface: an Arabic or Hebrew paragraph lines up on the right, where its
 * first word and its final punctuation belong. Interface text keeps the interface's direction.
 */
export function userTextDirectionStyle(text: string | null | undefined): TextStyle | undefined {
  return isRightToLeftText(text) ? RIGHT_TO_LEFT_STYLE : undefined;
}
