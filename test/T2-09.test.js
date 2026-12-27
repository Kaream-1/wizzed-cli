'use strict';
// R2-09: an `unknown` risk fact raises the class by one step, up to protected. Several unknown facts still raise it by one step.
const test = require('node:test'), assert = require('assert');
const { classify } = require('../core/class.js');
const sample = require('./sample-profile.js');

function classOf(paths, facts, factPaths = {}) {
  const p = sample();
  Object.assign(p.facts, { regulated: 'no' }, facts); p.factPaths = factPaths;
  p.classes = { careful: ['careful/**'], protected: ['protected/**'] };
  return classify(p, paths).class;
}
const places = [['a'], ['careful/a'], ['protected/a']];

test('T2-09 one step for one unknown fact, and one step for several', () => {
  assert.deepEqual(places.map(p => classOf(p, {})), ['ordinary', 'careful', 'protected']);
  for (const facts of [{ money: 'unknown' }, { tenants: 'unknown' }, { children: 'unknown' }, { money: 'unknown', health: 'unknown', safety: 'unknown', tenants: 'unknown' }]) {
    assert.deepEqual(places.map(p => classOf(p, facts)), ['careful', 'protected', 'protected'], JSON.stringify(facts));
  }
});

test('T2-09 only where the fact concerns the change; without paths it concerns every one', () => {
  const linked = { money: ['pay/**'] };
  assert.equal(classOf(['a'], { money: 'unknown' }, linked), 'ordinary');
  assert.equal(classOf(['a', 'pay/b'], { money: 'unknown' }, linked), 'careful');
  assert.equal(classOf(['a'], { money: 'unknown' }, { money: [] }), 'careful');
  assert.equal(classOf(['a'], { money: 'unknown', health: 'unknown' }, linked), 'careful');
  assert.equal(classOf([], { money: 'unknown' }), 'ordinary', 'no change, no risk');
});

test('T2-09 the step comes after the other rules, and the reason is named', () => {
  assert.equal(classOf(['a'], { money: 'unknown', health: 'yes' }), 'protected');
  const p = sample(); p.classes.careful = ['a'];
  assert.deepEqual(classify(p, ['a']), { class: 'protected', reasons: [
    { class: 'careful', rule: 'classes.careful', paths: ['a'] },
    { class: 'protected', rule: 'facts.regulated is unknown: one step higher', paths: ['a'] },
  ] });
});
