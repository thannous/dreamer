import { fromMarkdown } from 'mdast-util-from-markdown';

export const MAX_MARKDOWN_INPUT_LENGTH = 50_000;

export function shouldRenderMarkdown(value: string): boolean {
  return value.length <= MAX_MARKDOWN_INPUT_LENGTH;
}

export function isAllowedMarkdownUrl(url: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(url.trim()) && !/[\u0000-\u001f\u007f]/.test(url);
}

type MarkdownNode = {
  type: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: MarkdownNode[];
  url?: string;
  identifier?: string;
  alt?: string | null;
  value?: string;
};

const literal = (text: string): string => text.replace(/[\\`*_{}[\]()#+.!<>~|\-]/g, '\\$&');
const nodeText = (node: MarkdownNode): string => node.value ?? node.alt ?? node.children?.map(nodeText).join('') ?? '';

/**
 * Applies the policy to a source. Source offsets keep all other Markdown (including code
 * fences and incomplete streams) untouched. `writeHtml` says what a tag becomes.
 */
function rewrite(source: string, writeHtml: (value: string, start: number, parent: MarkdownNode) => string): string {
  if (!/!\[|<|]\s*(?:\(|\[|:)/.test(source)) return source;
  const tree = fromMarkdown(source);
  const definitions = new Map<string, string>();
  const walk = (node: MarkdownNode, visit: (node: MarkdownNode) => void) => {
    visit(node);
    node.children?.forEach((child) => walk(child, visit));
  };
  walk(tree, (node) => {
    if (node.type === 'definition' && node.identifier && node.url && !definitions.has(node.identifier)) {
      definitions.set(node.identifier, node.url);
    }
  });
  const edits: { start: number; end: number; text: string }[] = [];
  const sanitize = (node: MarkdownNode, parent: MarkdownNode) => {
    const url = node.type === 'linkReference' ? definitions.get(node.identifier ?? '') : node.url;
    const blocked = node.type === 'image' || node.type === 'imageReference' || node.type === 'html'
      || ((node.type === 'link' || node.type === 'linkReference') && url != null && !isAllowedMarkdownUrl(url));
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (blocked && start != null && end != null) {
      edits.push({ start, end, text: node.type === 'html' ? writeHtml(node.value ?? '', start, parent) : literal(nodeText(node)) });
    } else {
      node.children?.forEach((child) => sanitize(child, node));
    }
  };
  sanitize(tree, tree);
  let result = source;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  }
  return result;
}

/**
 * Native rendering stays fast for ordinary prose. Only content containing media,
 * HTML or explicit links needs this syntax-aware policy pass.
 */
export function sanitizeMarkdown(source: string): string {
  return rewrite(source, () => '');
}

/** Where a tag is one word of a sentence. Anywhere else it opens an HTML block of its own. */
const SENTENCES = new Set(['paragraph', 'heading', 'emphasis', 'strong', 'link', 'linkReference']);

/**
 * For what a person typed, where <moon> is a word of theirs: the same policy, but a tag stays
 * readable as inert text. Null where only plain text shows the message as typed: an HTML block
 * decides how the lines after it are read (an image quoted as code would load once the block
 * became a sentence), and the renderer shows an escape written right after « :// ».
 */
export function sanitizeTypedMarkdown(source: string): string | null {
  let readable = true;
  const keepWord = (value: string, start: number, parent: MarkdownNode) => {
    if (!SENTENCES.has(parent.type) || /[\r\n]/.test(value) || source.slice(0, start).endsWith('://')) readable = false;
    return literal(value);
  };
  const result = rewrite(source, keepWord);
  // An escaped word can still complete a reference: what is shown must need no further change.
  return readable && rewrite(result, keepWord) === result ? result : null;
}
