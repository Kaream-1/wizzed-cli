'use strict';
// R2-14: the reviewer is a new session, not the author's, without write access.
const test = require('node:test'), assert = require('assert');
const { reviewable, answer } = require('./review-project.js');

test('T2-14: another session, with a right to read only, and the record beside the evidence', async t => {
  const p = await reviewable(t), r = await p.review(answer()), [s] = p.sessions(), [record] = p.reviews();
  assert.deepEqual([r.exitCode, r.errors, p.reviews().length, p.sessions().length], [0, [], 1, 1]);
  assert.notEqual(record.reviewer.session, p.env.WZ_SESSION);
  assert.equal(record.reviewer.session, s.words[s.words.indexOf('--session-id') + 1]);
  for (const name of ['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell']) assert.ok(!s.words[s.words.indexOf('--tools') + 1].split(',').includes(name), name);
  assert.deepEqual([record.verdict, record.commit, record.package, record.kind, record.acceptance[0].met], ['pass', p.first, 'p-1', 'general', 'yes']);
});

test('T2-14: a session with more rights than it was given makes no review', async t => {
  const p = await reviewable(t);
  p.agent.be({ session: { init: { tools: ['Read', 'Write'] } } });
  const r = await p.wz(['review'], p.env);
  assert.deepEqual([p.codes(r), p.reviews()], [['NO_REVIEW'], []]);
});

test('T2-14: only a ready commit is reviewed, and only for the holder of the package', async t => {
  const p = await reviewable(t, { ready: false }), early = await p.review(answer());
  assert.deepEqual([early.exitCode, early.errors[0].code, p.sessions().length], [4, 'NOT_READY', 0]);
  await p.final();
  const other = await p.wz(['review'], { ...p.env, WZ_SESSION: 'two' });
  assert.deepEqual([other.exitCode, p.codes(other), p.sessions().length], [4, ['NO_CLAIM'], 0]);
});
