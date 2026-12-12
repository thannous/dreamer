const assert = require('node:assert/strict');
const { test } = require('node:test');
const { countsAsPublished } = require('./mobile-publication.cjs');

const candidate = Object.freeze({ app: 'lucid', platform: 'ios', version: '1.2.3', build: '12', sourceRef: 'a0'.repeat(20) });
const receipt = Object.freeze({ ...candidate, channel: 'app-store', state: 'waiting-for-review' });

test('version accounting distinguishes review and distribution from internal tests and transfers', () => {
  for (const app of ['noctalia', 'lucid', 'meditation']) {
    for (const platform of ['ios', 'android']) {
      const expected = { ...candidate, app, platform };
      for (const channel of ['app-store', 'testflight', 'internal', 'closed', 'open', 'production', 'other', null]) {
        for (const state of ['uploaded', 'processing', 'waiting-for-review', 'in-review', 'released',
          'draft', 'inProgress', 'completed', 'unknown', null]) {
          const eligible = platform === 'ios'
            ? channel === 'app-store' && ['waiting-for-review', 'in-review', 'released'].includes(state)
            : ['closed', 'open', 'production'].includes(channel) && ['completed', 'inProgress'].includes(state);
          assert.equal(countsAsPublished(expected, { ...expected, channel, state }), eligible,
            [app, platform, channel, state].join('/'));
        }
      }
    }
  }
});

test('one mismatched or absent field invalidates an otherwise complete receipt', () => {
  for (const [field, value] of Object.entries({
    app: 'meditation', platform: 'android', version: '1.2.4', build: '13', sourceRef: 'f'.repeat(40),
  })) {
    assert.equal(countsAsPublished(candidate, { ...receipt, [field]: value }), false);
    const missing = { ...receipt };
    delete missing[field];
    assert.equal(countsAsPublished(candidate, missing), false);
    assert.equal(countsAsPublished(missing, receipt), false);
  }
});

test('even matching malformed values cannot freeze a release', () => {
  for (const input of [null, [], false, 1, 'ios', {}]) {
    assert.equal(countsAsPublished(input, receipt), false);
    assert.equal(countsAsPublished(candidate, input), false);
  }
  for (const channel of [['app-store'], ['internal'], { toString: 'app-store' }]) {
    assert.equal(countsAsPublished(candidate, { ...receipt, channel }), false);
    const android = { ...candidate, platform: 'android' };
    assert.equal(countsAsPublished(android, { ...android, channel, state: 'completed' }), false);
  }
  for (const [field, values] of Object.entries({
    app: ['dreamer', 'constructor'], platform: ['IOS', 'web'], version: ['1.2', '1.2.3-beta'],
    build: ['0', '01', '-1', '12.3', ' 12'], sourceRef: ['a'.repeat(39), 'A'.repeat(40), 'g'.repeat(40)],
  })) {
    for (const value of [...values, null, 12, [candidate[field]]]) {
      assert.equal(countsAsPublished({ ...candidate, [field]: value }, { ...receipt, [field]: value }), false);
    }
  }
});
