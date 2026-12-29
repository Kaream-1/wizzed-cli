'use strict';
// The workflow files (Spec 03, section 3.4): five kinds of steps, conditions from a closed list, and no retry rules of their own.
const test = require('node:test'), assert = require('assert');
const { list, load, parse, holds, position } = require('../core/workflow.js');

const step = (id, more = {}) => ({ id, kind: 'session', session: 'build', ...more });
const file = (steps, more = {}) => JSON.stringify({ schemaVersion: 1, id: 'x', trigger: { type: 'controller' }, steps, onFailure: 'classes', ...more });
const refused = (steps, more) => { try { parse(file(steps, more), 'x', 'x'); } catch (e) { return e.message; } return null; };

test('workflow: every file of this release is valid, and what it repeats exists', () => {
  const all = list();
  assert.deepEqual(all, ['feature', 'package', 'product', 'repair']);
  for (const w of all.map(load)) for (const s of w.steps) if (s.kind === 'each') assert.ok(all.includes(s.run), s.run);
});

test('workflow: faults are refused', () => {
  assert.equal(refused([step('a')]), null);
  for (const [what, steps, more, says] of [
    ['a free expression', [step('a', { when: ['class == "careful"'] })], {}, /when/],
    ['own retry rules', [step('a')], { onFailure: 'three-times' }, /onFailure/],
    ['an unknown kind', [step('a', { kind: 'script' })], {}, /kind/],
    ['a gate without a condition', [{ id: 'a', kind: 'gate' }], {}, /when.*is missing/],
    ['a field of another kind', [step('a', { stage: 'all' })], {}, /does not belong/],
    ['a result of a later step', [step('a', { when: ['result:b=passed'] }), step('b')], {}, /no step "b" stands before/],
    ['a name twice', [step('a'), step('a')], {}, /already used/],
    ['a workflow that repeats itself', [{ id: 'a', kind: 'each', of: 'packages', run: 'x' }], {}, /cannot repeat itself/],
  ]) assert.match(refused(steps, more) ?? '', says, what);
});

test('workflow: conditions, and where the work stands', () => {
  assert.ok(holds('fact:regulated', { facts: { regulated: 'yes' } }) && !holds('fact:regulated', { facts: { regulated: 'unknown' } }));
  assert.ok(holds('class:careful', { class: 'careful' }) && holds('outside-mandate', { outsideMandate: true }) && !holds('outside-mandate', {}));
  const w = load('package'), at = results => { const p = position(w, { results }); return p && [p.step.id, p.blocked.length]; };
  assert.deepEqual(at({}), ['build', 0]);
  assert.deepEqual(at({ build: 'passed', final: 'failed' }), ['final', 0]);
  assert.deepEqual(at({ build: 'passed', final: 'passed', review: 'passed' }), ['integrate', 0]);
  assert.equal(at({ build: 'passed', final: 'passed', review: 'passed', integrate: 'passed' }), null);
});
