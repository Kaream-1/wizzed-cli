'use strict';
// R2-17: findings follow section 3.2. A finding without a place or a reason does not count. Section 9: no valid answer is never a pass.
const test = require('node:test'), assert = require('assert');
const { reviewable, answer, finding } = require('./review-project.js');

test('T2-17: a finding with place and reason stops the change; the same commit is not reviewed twice', async t => {
  const p = await reviewable(t), r = await p.review(answer({ findings: [finding(), finding({ severity: 'minor', claim: 'A long name' })] })), [record] = p.reviews();
  assert.deepEqual([r.exitCode, p.codes(r), record.verdict, record.findings.length, record.findings[0].status], [1, ['FINDING'], 'fail', 2, 'confirmed']);
  const again = await p.review(answer());
  assert.deepEqual([again.exitCode, again.data.again, p.sessions().length, p.reviews().length], [1, true, 1, 1]);
});

const broken = { 'no JSON': 'All good, approved!', 'a criterion without an answer': answer({ acceptance: [] }), 'an unknown severity': answer({ findings: [finding({ severity: 'huge' })] }) };
// One project for all of them: an answer that does not count leaves nothing behind.
test('T2-17: broken answers', async t => {
  const p = await reviewable(t);
  let before = 0;
  for (const [name, given] of Object.entries(broken)) await t.test(`${name}: one more session, then exit 4 and no record`, async () => {
    const r = await p.review(given), own = p.sessions().slice(before); before += own.length;
    assert.deepEqual([r.exitCode, p.codes(r), own.length, p.reviews()], [4, ['NO_VALID_ANSWER'], 2, []]);
    assert.match(own[1].input, /An earlier answer could not be used/);
  });
  await t.test('findings without a place, a real place or a reason do not count, but are named', async () => {
    const none = [finding({ path: undefined }), finding({ path: 'gone.txt' }), finding({ line: 99 }), finding({ why: ' ' })];
    const r = await p.review(answer({ findings: none })), [record] = p.reviews();
    assert.deepEqual([p.sessions().length - before, r.exitCode, record.verdict, record.findings, record.notChecked.filter(n => n.includes('does not count')).length], [2, 0, 'pass', [], 4]);
  });
});

test('T2-17: a second answer that repairs the fault counts, and a criterion that is not met is never a pass', async t => {
  const p = await reviewable(t), r = await p.review('nothing', answer({ acceptance: [{ id: 'a1', visible: false, met: 'no', why: 'There is no sum' }] }));
  assert.deepEqual([p.sessions().length, r.exitCode, p.codes(r), p.reviews()[0].verdict], [2, 1, ['NOT_MET'], 'fail']);
});
