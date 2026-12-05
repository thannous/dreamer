// The lint rules that stand in for sentences of the agent guides: each case is
// code the guide used to forbid in prose, or code the rule must leave alone.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Linter } = require('eslint');
const plugin = require('./eslint-noctalia-rules.cjs');

function lint(code, rule, options = []) {
  const messages = new Linter().verify(code, [{
    files: ['**/*.jsx'],
    plugins: { noctalia: plugin },
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: { [`noctalia/${rule}`]: ['error', ...options] },
  }], 'probe.jsx');
  assert.deepEqual(messages.filter(message => message.fatal), [], 'the probe parses');
  return messages.map(message => message.message);
}

const champagne = [{ fill: 'champagne', instead: 'Use `text-champagne-on`.' }];

test('the fill colour used as a text colour is refused, with what to write instead', () => {
  for (const code of [
    'const c = "px-2 text-champagne";',
    'const c = "dark:text-champagne";',
    'const c = "text-champagne/60";',
    'const c = `text-champagne ${more}`;',
    'const view = <Label className={on ? "text-champagne" : "text-ivory"} />;',
  ]) {
    const messages = lint(code, 'no-fill-as-text', champagne);
    assert.equal(messages.length, 1, code);
    assert.match(messages[0], /Use `text-champagne-on`\./);
  }
});

test('the readable variants and the fill used as a fill pass', () => {
  for (const code of [
    'const c = "text-champagne-on bg-champagne border-champagne";',
    'const c = "text-champagne-text";',
    'const c = "context-champagne";',
  ]) assert.deepEqual(lint(code, 'no-fill-as-text', champagne), [], code);
});

const text = [{ components: ['Text'], colours: ['ivory', 'ivory-muted', 'champagne-on'] }];

test('a colour class on the tone-carrying component is refused wherever the class string sits', () => {
  for (const code of [
    'const a = <Text className="mt-2 text-ivory-muted">a</Text>;',
    'const a = <Text className={muted ? "text-ivory" : "mt-2"}>a</Text>;',
    'const a = <Text className={cn("mt-2", { "text-champagne-on": on })}>a</Text>;',
    'const a = <Text className={`mt-2 text-ivory ${more}`}>a</Text>;',
  ]) assert.equal(lint(code, 'no-text-colour-class', text).length, 1, code);
});

test('size classes on that component, and colour classes on another one, pass', () => {
  for (const code of [
    'const a = <Text className="text-body text-center mt-2" tone="muted">a</Text>;',
    'const a = <Text tone="accent">a</Text>;',
    'const a = <RNText className="text-ivory">a</RNText>;',
    'const a = <View className="text-ivory"><Text>a</Text></View>;',
  ]) assert.deepEqual(lint(code, 'no-text-colour-class', text), [], code);
});

test('a colour written in the code is refused; a token name or a computed value is not', () => {
  for (const code of [
    'const s = { backgroundColor: "#FF0000" };',
    'const s = { color: "#fff" };',
    'const s = { shadowColor: "rgba(3, 4, 13, 0.6)" };',
    'const s = { boxShadow: "0 0 12px rgba(212, 165, 116, 0.16)" };',
    'const s = `rgba(${red}, ${green}, ${blue}, 0.5)`;',
    'const s = "hsl(20 30% 40%)";',
    'const c = "bg-[#FF0000] p-2";',
    'const s = { boxShadow: "0 0 12px #D4A574" };',
    'const s = "oklch(70% 0.1 200)";',
  ]) assert.equal(lint(code, 'no-colour-literal').length, 1, code);
  for (const code of [
    'const s = { backgroundColor: theme.accent };',
    'const c = "bg-ink-card";',
    'const id = "#section";',
    'const tag = "#1";',
    'const link = "/guide#abc123-section";',
    'const entity = "&#123;";',
    'const s = "argb(1)";',
  ]) assert.deepEqual(lint(code, 'no-colour-literal'), [], code);
});

test('a repeating animation in a file that never reads the reduced-motion preference is refused', () => {
  assert.equal(lint('function useLoop() { value.value = withRepeat(withTiming(1), -1); }', 'loop-respects-reduced-motion').length, 1);
  assert.deepEqual(lint(
    'function useLoop() { const reduced = useReducedMotion(); if (!reduced) value.value = withRepeat(withTiming(1), -1); }',
    'loop-respects-reduced-motion',
  ), []);
  assert.deepEqual(lint('function once() { value.value = withTiming(1); }', 'loop-respects-reduced-motion'), []);
});
