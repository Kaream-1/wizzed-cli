'use strict';
// R2-20: every decision is made by the owner at a terminal. A run without a person is refused: from a script, and from each adapter.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { reviewable, answer, finding } = require('./review-project.js');
const { as, agreed } = require('./owner.js');
const { filesIn } = require('./helpers.js');
const adapters = require('../core/adapters.js');
const { decide } = require('../core/decide.js');

const stored = p => { const place = path.join(p.home, '.wizzed', 'records', 'decisions'); return fs.existsSync(place) ? filesIn(place) : []; };

test('T2-20: who may decide, and what is recorded', async t => {
  const p = await reviewable(t, { change: agreed() }), accept = ['review', '--decide', 'accept'];
  assert.equal((await p.review(answer())).exitCode, 0);
  await t.test('a script: refused', async () => {
    const r = await as(p, accept, { person: [] });
    assert.deepEqual([r.exitCode, r.errors[0].code], [3, 'NO_PERSON']);
  });
  await t.test('a session of each adapter: refused, also with a terminal', async () => {
    assert.ok(adapters.list().length);
    for (const a of adapters.list()) {
      const r = await as(p, accept, { env: { WZ_AGENT: a.id, WZ_SESSION: 's-1' } });
      assert.deepEqual([r.exitCode, r.errors[0].code], [3, 'NO_PERSON'], a.id);
    }
  });
  await t.test('every type of decision goes through the same door', async () => {
    for (const type of ['change', 'contract', 'mandate', 'milestone']) await assert.rejects(decide({ project: 'x', type, name: 'p-1', commit: p.first, level: 'ordinary', decision: 'accept', details: { objective: 'o' } }, ''), { code: 'NO_PERSON' });
  });
  await t.test('return and reject need a reason, and an unknown word is no decision', async () => {
    for (const words of [['return'], ['reject'], ['return', '--reason', '  '], ['return', '--reason', 'Not good'], ['yes']]) assert.equal((await as(p, ['review', '--decide', ...words])).exitCode, 2, words.join(' '));
  });
  await t.test('an answer other than yes records nothing', async () => {
    assert.equal((await as(p, accept, { says: 'maybe' })).errors[0].code, 'NOT_AGREED');
    assert.deepEqual(stored(p), []);
  });
  await t.test('the owner accepts: one record, and a changed one is refused', async () => {
    const r = await as(p, accept), { decision: d } = r.data;
    assert.equal(r.exitCode, 0, JSON.stringify(r.errors));
    assert.deepEqual([d.type, d.package, d.commit, d.class, d.decision, d.by, d.qualifiedReviewer], ['change', 'p-1', p.first, 'ordinary', 'accept', 'owner', null]);
    assert.ok(Number.isInteger(d.secondsOnPage));
    const [file] = stored(p), text = fs.readFileSync(file, 'utf8');
    assert.deepEqual(JSON.parse(text), d);
    fs.writeFileSync(file, text.replace('"accept"', '"reject"'));
    assert.equal((await p.wz(['state'], p.env)).errors[0].code, 'DAMAGED_RECORD');
    fs.writeFileSync(file, text);
  });
  await t.test('a commit that is not ready or not reviewed cannot be accepted, but returned', async () => {
    p.commit({ 'src.txt': 'other\n' });
    assert.equal((await as(p, accept)).errors[0].code, 'NOT_READY');
    await p.final();
    assert.equal((await as(p, accept)).errors[0].code, 'NOT_REVIEWED');
    const r = await as(p, ['review', '--decide', 'return', '--reason', 'incomplete: The sum needs a unit']);
    assert.deepEqual([r.exitCode, r.data.decision.reason], [0, 'incomplete: The sum needs a unit']);
  });
  await t.test('against the review only with a reason', async () => {
    assert.equal((await p.review(answer({ findings: [finding()] }))).exitCode, 1);
    assert.equal((await as(p, accept)).errors[0].code, 'REASON_NEEDED');
    assert.equal((await as(p, [...accept, '--reason', 'Known, and right for now'])).exitCode, 0);
  });
});
