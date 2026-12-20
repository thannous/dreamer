import type { Nodes } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import React, { useMemo, useState } from 'react';
import { Platform, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { sparklePath } from '@/apps/dreamer/features/journal/story/sparkle';
import { MarkdownText } from '@/apps/dreamer/core/ui/MarkdownText';
import { journalAppearance } from './journalAppearance';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import { MAX_MARKDOWN_INPUT_LENGTH } from '@/apps/dreamer/core/ui/markdownSecurity';

/**
 * The typography of a dream page set as a book: a measure the eye can follow, sections
 * opened by an ornament and a line of spaced capitals, and the story opening on a raised
 * initial. Shared by the dream page and its drawn likeness, so a page turned to keeps
 * its place.
 */

/**
 * The page's text block on a wide screen, its 16-point margins included, centred as a
 * book's text block is on its page; a phone's page is narrower than this.
 */
export const BOOK_MEASURE = 640;

function useInk() {
  const { mode, ambience } = useTheme();
  return journalAppearance(mode, ambience);
}

/** The four-pointed star of the dream story, small, in the page's accent ink. Decorative. */
export function BookStar({ size = 5, opacity = 1 }: { size?: number; opacity?: number }) {
  const ink = useInk();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={size * 2} height={size * 2}>
        <Path d={sparklePath(size, size, size)} fill={ink.accent} opacity={opacity} />
      </Svg>
    </View>
  );
}

function Hairline({ width = 32 }: { width?: number }) {
  return <View className="h-px bg-champagne opacity-40" style={{ width }} />;
}

/** A break between two parts of the page: two hairlines either side of a star. Decorative. */
export function BookOrnament({ className = '', width = 32 }: { className?: string; width?: number }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      className={`flex-row items-center justify-center gap-2.5 ${className}`}>
      <Hairline width={width} />
      <BookStar />
      <Hairline width={width} />
    </View>
  );
}

/**
 * A section's opening, as a book sets it: its name in spaced capitals between two
 * hairlines, centred. `scale` follows the page's bounded text scale.
 */
export function BookSectionMark({ label, testID, scale = 1, className = '' }: {
  label: string;
  testID?: string;
  scale?: number;
  className?: string;
}) {
  const ink = useInk();
  return (
    <View className={`flex-row items-center justify-center gap-3 ${className}`}>
      <Hairline width={24} />
      <Text allowFontScaling={false} accessibilityRole="header" testID={testID}
        style={{ fontFamily: Fonts.outfit.medium, fontSize: 12 * scale, lineHeight: 18 * scale, letterSpacing: 2.3, color: ink.accent }}
        className="shrink text-center uppercase text-champagne-on">
        {label}
      </Text>
      <Hairline width={24} />
    </View>
  );
}

/** A part within a section, such as the dream's symbols: centred italic under a small star. */
export function BookSubheading({ children }: { children: string }) {
  return (
    <View className="items-center gap-2">
      <BookStar size={4} opacity={0.7} />
      <Text accessibilityRole="header" className="text-center font-serif-italic text-[20px] leading-7 text-ivory">
        {children}
      </Text>
    </View>
  );
}

/**
 * Body text of the page: a serif at a book's reading size, set ragged right, as books
 * with a narrow measure are: without hyphenation, justified lines open wide gaps.
 */
export function useBookBody(italic = false) {
  const ink = useInk();
  return useMemo(() => ({
    fontFamily: italic ? Fonts.lora.regularItalic : Fonts.lora.regular,
    fontSize: 17,
    lineHeight: 28,
    color: ink.prose,
  }), [ink.prose, italic]);
}

/** GitHub's additions to Markdown, which the CommonMark parser does not know: tables, struck text and bare links. */
const GFM_SYNTAX = /[|~@]|:\/\/|www\./i;

/**
 * A named or numeric character reference. Native bundles decode only a few
 * named ones in JS (scripts/metro-shims/character-entities-lite.js), so the
 * parse below cannot be trusted to spot the others; the renderer decodes all.
 */
const CHARACTER_REFERENCE = /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/i;

/**
 * Null keeps the whole story in one selectable Text. Raw HTML in a personal
 * story is literal text too: sending it to the shared sanitizer would erase it.
 */
function storyMarkdown(text: string): string | null {
  if (text.length > MAX_MARKDOWN_INPUT_LENGTH) return null;
  const needsRenderer = GFM_SYNTAX.test(text) || CHARACTER_REFERENCE.test(text);
  if (needsRenderer && !text.includes('<')) return text;

  const tree = fromMarkdown(text);
  function isLiteral(node: Nodes): boolean {
    if (node.type === 'html') return true;
    if (node.type === 'paragraph') return node.children.every(isLiteral);
    return node.type === 'text' && node.position?.start.offset != null && node.position.end.offset != null
      && text.slice(node.position.start.offset, node.position.end.offset) === node.value;
  }
  if (!needsRenderer && tree.children.every(isLiteral)) return null;
  if (!text.includes('<')) return text;

  // Escape only tag-shaped words inside Markdown, never code or autolinks.
  // Leave complex HTML as inert Text rather than parsing its contents again.
  const parts: string[] = [];
  let start = 0;
  function preserveWords(node: Nodes): boolean {
    if (node.type !== 'html') return !('children' in node) || node.children.every(preserveWords);
    const offset = node.position?.start.offset;
    if (offset == null || !/^<\/?[a-z][a-z\d-]*>$/i.test(node.value)) return false;
    parts.push(text.slice(start, offset), '\\');
    start = offset;
    return true;
  }
  if (!preserveWords(tree)) return null;
  const markdown = parts.join('') + text.slice(start);
  return markdown.length > MAX_MARKDOWN_INPUT_LENGTH ? null : markdown;
}

/** The story's initial: any opening quotation mark, then its first letter. */
const INITIAL_LETTER = /^[«"“‘'(\[¿¡]*\s?\p{L}/u;

/** The story's measures; the raised initial is set to them. */
const PROSE = { fontSize: 17, lineHeight: 29 };
const INITIAL = { fontSize: 56, lineHeight: 60 };
/** Half the difference of ascent and descent, per em, of Lora (the story) and Fraunces (the initial). */
const LORA_SHIFT = (1.006 - 0.274) / 2;
const FRAUNCES_SHIFT = (0.978 - 0.255) / 2;
/** Fraunces' capital height, per em: how far the initial stands above the line it opens. */
const FRAUNCES_CAP = 0.7;
const INITIAL_GAP = 3;
/**
 * Each initial's last measured width, and its letter's in the story, by size: a story set
 * again (a dream page taking over from its likeness) opens on its measured gap at once.
 */
const initialWidths = new Map<string, number>();

/**
 * The dreamer's story set as a book's first page: it opens on a raised initial in the
 * accent ink, standing on the first line. The words are the dreamer's own, unchanged and
 * in one selectable block, read and copied as written. A story written with Markdown
 * keeps the Markdown renderer, without the initial.
 */
export function BookProse({ text, testID }: { text: string; testID?: string }) {
  const ink = useInk();
  const { fontScale } = useWindowDimensions();
  const body = useBookBody();
  const story = text.trimStart();
  const markdown = useMemo(() => storyMarkdown(text), [text]);
  const initial = ink.light && markdown === null ? INITIAL_LETTER.exec(story)?.[0] : null;
  // The story keeps native font scaling; the initial follows it, within bounds.
  const textScale = Platform.OS === 'web' ? 1 : fontScale;
  const initialScale = Math.min(1.6, Math.max(1, textScale));
  const initialSize = INITIAL.fontSize * initialScale;
  const measured = { initial: `initial|${initial}|${initialSize}`, letter: `letter|${initial}|${PROSE.fontSize * textScale}` };
  const [widths, setWidths] = useState(() => ({
    initial: initialWidths.get(measured.initial) ?? initialSize * 0.7,
    letter: initialWidths.get(measured.letter) ?? PROSE.fontSize * textScale * 0.6,
  }));

  if (markdown !== null) {
    return <MarkdownText testID={testID} variant="reading" style={{ ...body, lineHeight: PROSE.lineHeight }}>{markdown}</MarkdownText>;
  }
  if (!initial) {
    return <Text selectable testID={testID} style={{ ...body, lineHeight: PROSE.lineHeight }}>{story}</Text>;
  }
  const rest = story.slice(initial.length);
  const prose = { ...body, fontSize: PROSE.fontSize, lineHeight: PROSE.lineHeight };
  const initialInk = { fontFamily: Fonts.fraunces.semiBold, fontSize: initialSize, color: ink.accent };
  // A line box sets its text on a baseline half the line down, shifted by the font's metrics.
  const proseBaseline = (PROSE.lineHeight * textScale) / 2 + PROSE.fontSize * textScale * LORA_SHIFT;
  // The room the initial takes above the first line.
  const rise = Math.max(0, Math.ceil(initialSize * FRAUNCES_CAP - proseBaseline + 2));

  if (Platform.OS === 'web') {
    // The browser sets the initial in the line itself, on its baseline, without
    // heightening the line: the text reads exactly as written.
    return (
      <View style={{ paddingTop: rise }}>
        <Text testID={testID} selectable style={prose}>
          <Text style={{ ...initialInk, lineHeight: 0, marginRight: INITIAL_GAP }}>{initial}</Text>
          {rest}
        </Text>
      </View>
    );
  }

  // A native line takes one height for all its text, so the initial is drawn beside the
  // story, on its first line's baseline. The story keeps its own first letter, unseen, then
  // an inline spacer up to the drawn initial's width, so it is selected, copied and read
  // aloud whole. Letter spacing on that letter did not open the gap on the iPhone: the
  // drawn J of « J’étais » covered its apostrophe and touched the next letter.
  const initialLine = INITIAL.lineHeight * initialScale;
  const initialBaseline = initialLine / 2 + initialSize * FRAUNCES_SHIFT;
  const measure = (key: 'initial' | 'letter') => ({ nativeEvent: { layout } }: { nativeEvent: { layout: { width: number } } }) => {
    initialWidths.set(measured[key], layout.width);
    setWidths((previous) => Math.abs(previous[key] - layout.width) < 0.5 ? previous : { ...previous, [key]: layout.width });
  };
  const spacer = Math.max(0, widths.initial + INITIAL_GAP - widths.letter);
  const hidden = { accessible: false, importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true, selectable: false } as const;
  return (
    <View style={{ paddingTop: rise }}>
      <Text {...hidden} allowFontScaling={false} onLayout={measure('initial')}
        style={{ ...initialInk, lineHeight: initialLine, position: 'absolute', left: 0, top: rise + proseBaseline - initialBaseline }}>
        {initial}
      </Text>
      <Text {...hidden} onLayout={measure('letter')} style={{ ...prose, position: 'absolute', left: 0, top: 0, opacity: 0 }}>
        {initial}
      </Text>
      <Text testID={testID} selectable style={prose}>
        {/* Android reads a colour of 0, transparent, as none and inks the letter as the story: a clear white is not 0. */}
        <Text style={{ color: 'rgba(255, 255, 255, 0)' }}>{initial}</Text>
        <View style={{ width: spacer, height: 1 }} />
        {rest}
      </Text>
    </View>
  );
}
