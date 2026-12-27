'use strict';
// R2-18: a new commit makes an earlier review invalid, except when only files changed that the reviewer asked for: then a short second
// review of the difference is enough.
const test = require('node:test'), assert = require('assert');
const { reviewable, answer, finding } = require('./review-project.js');

test('T2-18: both cases', async t => {
  const p = await reviewable(t, { files: { 'other.txt': 'first text of the other file\n' } }), input = () => p.sessions().at(-1).input;
  assert.equal((await p.review(answer({ findings: [finding()] }))).exitCode, 1);
  await t.test('only the file that was asked for: the second review sees the difference and the first findings', async () => {
    const commit = p.commit({ 'src.txt': 'repaired\n' }); await p.final();
    const r = await p.review(answer());
    assert.deepEqual([r.exitCode, r.data.review.commit, r.data.review.basedOn], [0, commit, p.first]);
    assert.ok(input().includes('The sum is wrong') && input().includes('+repaired') && !input().includes('first text of the other file'));
  });
  await t.test('another file: the earlier review is worth nothing, and the whole change is read again', async () => {
    p.commit({ 'other.txt': 'first text of the other file\nmore\n' }); await p.final();
    const r = await p.review(answer());
    assert.deepEqual([r.exitCode, r.data.review.basedOn], [0, null]);
    assert.ok(input().includes('+repaired') && input().includes('+first text of the other file') && !input().includes('The sum is wrong'));
  });
});
