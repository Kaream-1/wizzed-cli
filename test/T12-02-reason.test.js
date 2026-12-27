'use strict';
// R12-02: the owner names the reason with `wz review --decide`, with own words or without, and the outcome is there at once.
const test = require('node:test'), assert = require('assert');
const { reviewable, answer } = require('./review-project.js');
const { as, agreed } = require('./owner.js');
const { REASONS, chosen, reasonOf } = require('../core/decide.js');

test('T12-02: every reason of the list, with own words or without', () => {
  assert.deepEqual(REASONS, ['wrong-behaviour', 'incomplete', 'not-wanted', 'poor-quality', 'too-large', 'unclear-page', 'other']);
  for (const reason of REASONS) for (const decision of ['return', 'reject']) for (const words of [null, 'a: b\nc']) {
    const text = words ? `${reason}: ${words}` : reason;
    assert.equal(chosen(decision, text), reason);
    assert.deepEqual(reasonOf({ reason: text, details: { reason } }), { reason, words });
  }
  for (const wrong of ['', 'bad', 'bad: incomplete', 'incomplete and more', 'Incomplete']) assert.throws(() => chosen('return', wrong), { code: 'WRONG_USE', exitCode: 2 }, wrong);
  assert.equal(chosen('accept', 'any words'), null);
  assert.deepEqual(reasonOf({ reason: 'incomplete, I think', details: {} }), { reason: 'unavailable', words: 'incomplete, I think' }, 'nobody guesses the reason of an older record');
});

test('T12-02: returned, and then rejected without words', async t => {
  const p = await reviewable(t, { change: agreed() });
  assert.equal((await p.review(answer())).exitCode, 0);
  assert.match((await p.wz(['review', '--page'], p.env)).data.advice.text, /./);
  const r = await as(p, ['review', '--decide', 'return', '--reason', 'incomplete: the unit is missing']);
  assert.deepEqual([r.exitCode, r.data.decision.reason, r.data.decision.details.reason, r.warnings], [0, 'incomplete: the unit is missing', 'incomplete', []]);
  const list = async () => { const { exitCode, data } = await p.wz(['review', '--outcomes'], p.env); assert.equal(exitCode, 0); return data; };
  const first = await list(), [o] = first.outcomes;
  assert.deepEqual([first.added, o.decision, o.feedback, o.decisions.map(d => [d.reason, d.words])], [[], 'return', 'explicit', [['incomplete', 'the unit is missing']]], 'the decision had stored it already');
  assert.deepEqual([o.findings, o.sessions.find(s => s.step === 'review').skills.map(s => [s.name, s.sha256.length])], [[], [['review', 64]]]);
  assert.equal((await as(p, ['review', '--decide', 'reject', '--reason', 'not-wanted'])).exitCode, 0);
  assert.deepEqual((await list()).outcomes[0].decisions.map(d => [d.decision, d.reason, d.words]), [['return', 'incomplete', 'the unit is missing'], ['reject', 'not-wanted', null]]);
});
