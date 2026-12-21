const { parse } = require('../../../apps/site/dependencies')('parse5');
const { inlineLucideIcons } = require('../lucide-inline');

const SKIP = new Set([
  'head', 'script', 'style', 'svg', 'template', 'pre', 'code', 'kbd', 'samp', 'textarea', 'noscript',
]);

// Leave the original HTML, attributes, embedded data and entity encoding intact.
// Only edit the breakable space before a colon in reader-facing text.
function keepColonsWithWords(html) {
  if (!/[ \t\r\n]:(?=\s|<|\p{L}|$)/u.test(html)) return html;

  const edits = [];
  function visit(node, lang) {
    if (SKIP.has(node.tagName)) return;
    if (node.nodeName === '#text' && node.sourceCodeLocation) {
      const { startOffset, endOffset } = node.sourceCodeLocation;
      const source = html.slice(startOffset, endOffset);
      const separator = /^fr\b/i.test(lang) ? '\u00a0:' : ':';
      const text = source.replace(/[ \t\r\n]+:(?=\s|$|\p{L})/gu,
        (match, offset) => /\p{L}/u.test(source.charAt(offset + match.length)) ? separator + ' ' : separator);
      if (text !== source) edits.push({ startOffset, endOffset, text });
      return;
    }
    const language = node.attrs?.find(attr => attr.name === 'lang')?.value || lang;
    for (const child of node.childNodes || []) visit(child, language);
  }

  visit(parse(html, { sourceCodeLocationInfo: true }), '');
  let result = '';
  let offset = 0;
  for (const { startOffset, endOffset, text } of edits.sort((a, b) => a.startOffset - b.startOffset)) {
    result += html.slice(offset, startOffset) + text;
    offset = endOffset;
  }
  return result + html.slice(offset);
}

function finalizeSiteHtml(html) {
  return inlineLucideIcons(keepColonsWithWords(html));
}

module.exports = { finalizeSiteHtml, keepColonsWithWords };
