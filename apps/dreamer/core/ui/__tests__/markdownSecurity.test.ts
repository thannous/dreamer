import {
  MAX_MARKDOWN_INPUT_LENGTH,
  sanitizeMarkdown,
  sanitizeTypedMarkdown,
  isAllowedMarkdownUrl,
  shouldRenderMarkdown,
} from '@/apps/dreamer/core/ui/markdownSecurity';

describe('markdown security policy', () => {
  it('retains formatting and safe links without rewriting code examples', () => {
    const source = '# Titre\n\n**Gras** et *italique*\n\n- Liste\n\n[Site](https://example.com)\n\n`![image](https://example.com/pixel)`\n\n```html\n<img src="https://example.com">\n```';
    expect(sanitizeMarkdown(source)).toBe(source);
  });

  it('removes remote images, HTML and unsafe links including references', () => {
    const source = '![Photo](https://example.com/pixel)\n\n![Autre][image]\n\n[Ouvrir](javascript:alert%281%29)\n\n[Référence][bad]\n\n<img src="https://example.com/track">\n\n[image]: https://example.com/image\n[bad]: data:text/html,bad';
    const result = sanitizeMarkdown(source);
    expect(result).toContain('Photo\n\nAutre');
    expect(result).toContain('Ouvrir\n\nRéférence');
    expect(result).not.toContain('![');
    expect(result).not.toContain('<img');
    expect(result).not.toContain('[Ouvrir]');
    expect(result).not.toContain('[Référence]');
  });

  it('keeps a word a person typed between angle brackets as inert text', () => {
    const typed = 'I saw <moon>, then **a <b>bold</b> door** and ![Photo](https://example.com/pixel)';
    expect(sanitizeMarkdown(typed)).toBe('I saw , then **a bold door** and Photo');
    expect(sanitizeTypedMarkdown(typed)).toBe('I saw \\<moon\\>, then **a \\<b\\>bold\\</b\\> door** and Photo');
    expect(sanitizeTypedMarkdown('**No tag** here')).toBe('**No tag** here');
  });

  // Escaping these would change how the lines around them are read: quoted code became a live
  // remote image or link, or backslashes nobody typed showed up. The message is shown as typed.
  it.each([
    ['an image quoted as code under a comment', '<!-- logo -->\n    ![logo](https://example.com/p.png)'],
    ['a link quoted as code under a tag', '<pre>x</pre>\n    [x](javascript:alert(1))'],
    ['an image under a comment in a list', '- <!-- a -->\n      ![logo](https://example.com/p.png)'],
    ['a code span cut by a comment', 'x `y\n<!-- a -->\nz `![a](https://example.com/p.png)` w'],
    ['code inside a pasted block', '<pre>\n\n    foo(bar) - x.\n</pre>'],
    ['a tag that completes an image reference', '![<x>]\n\n[\\<x\\>]: https://example.com/p.png'],
    ['a word right after a web address starts', 'http://<ip>:3000'],
  ])('leaves %s to plain text', (_, typed) => {
    expect(sanitizeTypedMarkdown(typed)).toBeNull();
  });

  it('does not mistake unmatched code markers for protection around an image', () => {
    expect(sanitizeMarkdown('`unclosed\n\n![Photo](https://example.com/pixel)')).not.toContain('![');
    expect(sanitizeMarkdown('```invalid`fence\n![Photo](https://example.com/pixel)')).not.toContain('![');
    expect(sanitizeMarkdown('> ```\n> ![literal](https://example.com)\n> ```')).toContain('![literal]');
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'file:///private/file', 'intent:app', 'https:\n//example.com'])('blocks unsafe link %s', (url) => {
    expect(isAllowedMarkdownUrl(url)).toBe(false);
  });

  it.each(['https://example.com', 'http://example.com', 'mailto:hello@example.com', 'tel:+33123456789'])('allows deliberate navigation to %s', (url) => {
    expect(isAllowedMarkdownUrl(url)).toBe(true);
  });

  it('falls back to plain text before parsing oversized input', () => {
    expect(shouldRenderMarkdown('a'.repeat(MAX_MARKDOWN_INPUT_LENGTH))).toBe(true);
    expect(shouldRenderMarkdown('a'.repeat(MAX_MARKDOWN_INPUT_LENGTH + 1))).toBe(false);
  });
});
