// Expo Go lacks the native Markdown view. Its Jest double drops markdownStyle,
// so even light text over a night painting becomes the platform's default black.
// Only the local Dreamer mock uses this reader. MarkdownText still sanitizes the
// source, validates links and handles long or malformed input.
import { createElement } from 'react';
import { Text } from 'react-native';
import { fromMarkdown } from 'mdast-util-from-markdown';

export function EnrichedMarkdownText({
  markdown, markdownStyle, selectable, allowFontScaling, onLinkPress, onLinkLongPress,
}) {
  const { paragraph, strong, em, link, code } = markdownStyle;
  const render = (node, key) => {
    if (node.type === 'break') return '\n';
    if (node.type === 'text') return node.value;
    if (node.type === 'inlineCode' || node.type === 'code') {
      return createElement(Text, { key, style: code }, node.value);
    }
    const children = node.children?.map(render);
    if (node.type === 'link') {
      return createElement(Text, {
        key,
        accessibilityRole: 'link',
        style: { color: link.color, textDecorationLine: 'underline' },
        onPress: () => onLinkPress?.({ url: node.url }),
        onLongPress: () => onLinkLongPress?.({ url: node.url }),
      }, children);
    }
    if (node.type === 'strong' || node.type === 'emphasis' || node.type === 'heading') {
      return createElement(Text, { key, style: node.type === 'emphasis' ? em : strong }, children);
    }
    if (node.type === 'list') {
      return children.map((item, index) => [
        index ? '\n' : '', node.ordered ? `${node.start + index}. ` : '• ', item,
      ]);
    }
    if (node.type === 'root' || node.type === 'blockquote' || node.type === 'listItem') {
      return children.map((block, index) => [index ? '\n\n' : '', block]);
    }
    return children ?? node.value ?? '';
  };
  // The native renderer omits the last paragraph's trailing margin.
  return createElement(Text, {
    selectable, allowFontScaling, style: { ...paragraph, marginBottom: 0 },
  }, render(fromMarkdown(markdown), 0));
}
