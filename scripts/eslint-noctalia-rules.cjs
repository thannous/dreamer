// Lint rules both ESLint configurations load (eslint.config.js and
// apps/meditation/eslint.config.js). Each one replaces a sentence the agent
// guides used to carry: its message says what to do instead, so the guide no
// longer has to.
'use strict';

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A `text-<name>` utility: not `text-<name>-on`, but `text-<name>/60` and
// `dark:text-<name>` count.
const textUtility = (names) => new RegExp(`(?<![\\w-])text-(${names.map(escape).join('|')})(?![\\w-])`);

/** Every static string of a node: literals, template chunks, and those nested in calls, arrays, objects, ternaries. */
function staticStrings(node, out = []) {
  if (!node || typeof node.type !== 'string') return out;
  if (node.type === 'Literal') {
    if (typeof node.value === 'string') out.push({ node, text: node.value });
    return out;
  }
  if (node.type === 'TemplateElement') {
    out.push({ node, text: node.value.cooked ?? node.value.raw });
    return out;
  }
  for (const [key, child] of Object.entries(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue;
    if (Array.isArray(child)) for (const item of child) staticStrings(item, out);
    else if (child && typeof child.type === 'string') staticStrings(child, out);
  }
  return out;
}

const fillAsText = {
  meta: {
    type: 'problem',
    schema: [{
      type: 'object',
      properties: { fill: { type: 'string' }, instead: { type: 'string' } },
      required: ['fill', 'instead'],
      additionalProperties: false,
    }],
    messages: {
      fill: '`text-{{fill}}` puts the fill colour on text and loses AA contrast in one of the themes. {{instead}}',
    },
  },
  create(context) {
    const { fill, instead } = context.options[0];
    const pattern = textUtility([fill]);
    const check = (node, text) => {
      if (pattern.test(text)) context.report({ node, messageId: 'fill', data: { fill, instead } });
    };
    return {
      Literal(node) { if (typeof node.value === 'string') check(node, node.value); },
      TemplateElement(node) { check(node, node.value.cooked ?? node.value.raw); },
    };
  },
};

const textColourClass = {
  meta: {
    type: 'problem',
    schema: [{
      type: 'object',
      properties: {
        components: { type: 'array', items: { type: 'string' } },
        colours: { type: 'array', items: { type: 'string' } },
      },
      required: ['components', 'colours'],
      additionalProperties: false,
    }],
    messages: {
      colour: '`{{utility}}` on <{{component}}> competes with the colour its `tone` sets, and stylesheet order decides, not class order: the override loses silently. Set `tone` instead.',
    },
  },
  create(context) {
    const { components, colours } = context.options[0];
    const pattern = textUtility(colours);
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== 'JSXIdentifier' || !components.includes(node.name.name)) return;
        const className = node.attributes.find(attribute => attribute.type === 'JSXAttribute' && attribute.name.name === 'className');
        if (!className?.value) return;
        for (const { node: at, text } of staticStrings(className.value)) {
          const match = pattern.exec(text);
          if (match) context.report({ node: at, messageId: 'colour', data: { utility: match[0], component: node.name.name } });
        }
      },
    };
  },
};

// A hex colour alone, in an arbitrary-value class (`bg-[#1a2b3c]`) or inside a shadow.
const HEX_COLOUR = /(?<![\w&#])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![\w-])/i;
const COLOUR_FUNCTION = /\b(?:rgba?|hsla?|oklch|oklab|hwb|lab|lch)\(/i;

const colourLiteral = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      literal: 'A colour written here drifts from the themes. Use a token class, or a raw value from constants/theme.ts for an SVG or a gradient stop.',
    },
  },
  create(context) {
    const check = (node, text) => {
      if (HEX_COLOUR.test(text) || COLOUR_FUNCTION.test(text)) context.report({ node, messageId: 'literal' });
    };
    return {
      Literal(node) { if (typeof node.value === 'string') check(node, node.value); },
      TemplateElement(node) { check(node, node.value.cooked ?? node.value.raw); },
    };
  },
};

const loopRespectsReducedMotion = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      loop: 'A repeating animation must stop for people who asked for reduced motion: read useReducedMotion() in this file and skip the loop when it is true.',
    },
  },
  create(context) {
    const loops = [];
    let readsPreference = false;
    return {
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'withRepeat') loops.push(node);
        if (node.callee.type === 'Identifier' && node.callee.name === 'useReducedMotion') readsPreference = true;
      },
      'Program:exit'() {
        if (readsPreference) return;
        for (const node of loops) context.report({ node, messageId: 'loop' });
      },
    };
  },
};

module.exports = {
  rules: {
    'no-fill-as-text': fillAsText,
    'no-text-colour-class': textColourClass,
    'no-colour-literal': colourLiteral,
    'loop-respects-reduced-motion': loopRespectsReducedMotion,
  },
  staticStrings,
};
