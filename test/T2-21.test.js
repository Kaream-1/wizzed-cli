'use strict';
// R2-21: a protected change, alone or inside a milestone, cannot be accepted without the name of the qualified reviewer in the record.
const test = require('node:test'), assert = require('assert');
const { reviewable, answer } = require('./review-project.js');
const { as, here } = require('./owner.js');
const { parseDecision } = require('../core/approval.js');
const { decide } = require('../core/decide.js');

test('T2-21: a protected change alone', async t => {
  const p = await reviewable(t, { change: x => { x.classes.protected = ['src.txt']; } }), accept = ['review', '--decide', 'accept'];
  assert.equal((await p.review(answer())).exitCode, 0);
  for (const more of [[], ['--reviewer', ' ']]) assert.deepEqual((await as(p, [...accept, ...more])).errors.map(e => e.code), ['REVIEWER_MISSING']);
  const r = await as(p, [...accept, '--reviewer', 'A. Person']);
  assert.deepEqual([r.exitCode, r.data.decision?.class, r.data.decision?.qualifiedReviewer], [0, 'protected', 'A. Person']);
  assert.equal((await as(p, ['review', '--decide', 'return', '--reason', 'incomplete'])).exitCode, 0, 'a no needs nobody else');
});

test('T2-21: inside a milestone', async t => {
  here(t);
  const milestone = { project: 'x', type: 'milestone', commit: 'a'.repeat(40), level: 'protected', decision: 'accept', details: { objective: 'o', milestone: 'm1' } };
  await assert.rejects(decide(milestone, ''), { code: 'REVIEWER_MISSING' });
  const record = more => JSON.stringify({ schemaVersion: 1, type: 'milestone', project: 'x', package: null, commit: 'a'.repeat(40), class: 'protected', decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '', at: '2026-12-27T10:00:00.000Z', secondsOnPage: null, details: {}, ...more });
  assert.throws(() => parseDecision(record(), 'x.json'), /qualifiedReviewer/, 'also a record that somebody wrote by hand does not count');
  assert.equal(parseDecision(record({ qualifiedReviewer: 'A. Person' }), 'x.json').qualifiedReviewer, 'A. Person');
});
