'use strict';
// R2-20 in `wz run`: what the owner answered decides whether a finished package gets another session, and the session is told why.
const test = require('node:test'), assert = require('assert');
const { runProject, NAME } = require('./run-project.js');
const { decide } = require('../core/decide.js');

test('T2-20: a returned package goes on with the reason, a rejected one stays closed', async t => {
  const p = await runProject(t, { work: [{ files: { 'p-1/a.txt': 'one\n' } }, { files: { 'p-1/a.txt': 'one euro\n' } }] });
  const first = p.ok(await p.run()).data, head = () => p.git('rev-parse', first.branch), sessions = () => p.agent.seen('session');
  const say = (decision, reason) => decide({ project: NAME, type: 'change', name: 'p-1', commit: head(), level: 'ordinary', decision, reason, details: {} }, '');
  const refusal = async () => { const r = await p.run('p-1', '--dry'); return [r.exitCode, r.errors[0]?.code]; };
  assert.equal(first.state, 'finished');
  await t.test('without an answer it is finished, and an accepted one too', async () => {
    assert.deepEqual(await refusal(), [3, 'FINISHED']);
    await say('accept', '');
    assert.deepEqual(await refusal(), [3, 'FINISHED']);
  });
  await t.test('returned: one more session on the same branch, from the returned commit', async () => {
    const returned = head();
    await say('return', 'The sum needs a unit');
    const state = (await p.wz(null, 'state', 'p-1')).data.packages[0];
    assert.deepEqual([state.decided.decision, state.decided.merged], ['return', false]);
    assert.match(state.next, /the owner returned it/);
    const { data } = p.ok(await p.run());
    assert.deepEqual([data.state, data.branch, sessions().length], ['finished', first.branch, 2]);
    assert.match(sessions()[1].input, /The owner looked at [0-9a-f]{12} and returned it: The sum needs a unit/);
    assert.notEqual(head(), returned);
    assert.equal(p.git('merge-base', returned, head()), returned, 'nothing was rewritten');
  });
  await t.test('the new commit waits for an answer of its own', async () => {
    assert.deepEqual(await refusal(), [3, 'FINISHED']);
  });
  await t.test('rejected: no session, until the owner says something else', async () => {
    await say('reject', 'We do not want this');
    const r = await p.run();
    assert.deepEqual([r.exitCode, r.errors[0].code, sessions().length], [3, 'REJECTED', 2]);
    assert.match(r.errors[0].message, /We do not want this/);
    await say('return', 'Smaller, please');
    assert.equal(p.ok(await p.run('p-1', '--dry')).data.next, 'session');
  });
});
