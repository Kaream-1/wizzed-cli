'use strict';
// E3-11: the page of a milestone, in the order of the specification, and the owner's answer to it.
const { test } = require('node:test'), assert = require('assert');
const { milestoneProject, P, ID } = require('./milestone-project.js');
const { pack } = require('./objective-project.js');
const { here } = require('./owner.js');

test('TE3-11 outcome, proof, protected changes, open points and the way back; the answer is recorded and recognised', async t => {
  const both = ['a1', 'a2'].map(id => ({ id, statement: 'works', proof: 'check:unit' }));
  const p = await milestoneProject(t, { agreed: c => { c.mandate.maxClass = 'protected'; c.mandate.protectedPaths = ['src/export/secret*']; }, profile: x => { x.classes.protected = ['src/export/secret*']; }, packages: [pack(P(1), { acceptance: both }), pack(P(2), { class: 'protected', touches: ['src/export/secret*'] })] });
  const decide = (...words) => p.wz(null, 'objective', '--decide', ID, ...words), code = r => [r.exitCode, r.errors[0]?.code], page = async () => p.ok(await p.wz(null, 'objective', '--page', ID));
  assert.deepEqual(code(await p.wz(null, 'objective', '--page', ID)), [4, 'NO_MILESTONE']);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  await p.integrated(2, { 'src/export/secret.txt': 'two\n' }, { security: 'pass' });
  p.say(a => { Object.assign(a.acceptance[1], { met: 'unproven', why: 'There was no second account' }); a.notChecked = ['Very large files']; });
  assert.ok((await p.look()).offered, 'an unproven item does not stop the offer');

  const { data, text } = await page(), parts = [...text.matchAll(/^(\d+)  (.*)$/gm)].map(m => +m[1]);
  assert.deepEqual(parts, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const part = n => text.split(new RegExp(`^${n}  `, 'm'))[1].split(new RegExp(`^${n + 1}  `, 'm'))[0];
  assert.match(part(1), /Shown to work: A file appears/);
  assert.match(part(2), /yes +a1: A file appears.*started it and looked.*unproven a2: The numbers are right.*There was no second account/s);
  assert.match(part(3), new RegExp(`${P(2)}: src/export/secret\\.txt; reviewed by any.*git diff [0-9a-f]{12} [0-9a-f]{12}`, 's'));
  assert.match(part(4), /! Not proven: a2/); assert.match(part(4), /- .*No CI/);
  assert.ok(part(5).indexOf(P(2)) < part(5).indexOf(P(1)), 'the protected one comes first');
  assert.match(part(7), /Not confirmed: One format is enough.*Very large files.*Still to come: m2, Second.*Not part of the objective: Other formats/s);
  assert.match(part(9), /git revert -m 1/); assert.match(part(10), /Look at what is not proven first.*Without an answer nothing happens/s);
  assert.equal(data.advice.decision, null); assert.ok(!/all good/i.test(text));
  assert.match(text, /not part of this version yet/);

  assert.equal((await decide('accept')).exitCode, 3, 'without a person nothing is recorded');
  const person = here(t);
  assert.deepEqual(code(await decide('accept', '--reason', 'seen')), [3, 'REVIEWER_MISSING']);
  assert.deepEqual(code(await decide('accept', '--reviewer', 'A. Expert')), [3, 'REASON_NEEDED']);
  assert.deepEqual(code(await decide('return')), [2, 'WRONG_USE']);
  assert.deepEqual(code(await decide('maybe')), [2, 'WRONG_USE']);
  const { decision } = p.ok(await decide('accept', '--reviewer', 'A. Expert', '--reason', 'I tried it with two accounts')).data;
  assert.match(person.shown[0], /10 {2}Accept this milestone\?/);
  assert.deepEqual([decision.type, decision.package, decision.commit, decision.class, decision.qualifiedReviewer], ['milestone', null, p.head(), 'protected', 'A. Expert']);
  assert.deepEqual(decision.details.items, [{ id: 'a1', met: 'yes' }, { id: 'a2', met: 'unproven' }]);
  assert.match((await page()).text, /Decided already: accept/);

  // The owner merges the branch of the milestone, and wz knows that it was accepted.
  p.git('merge', '-q', '--no-ff', '-m', 'Milestone', decision.details.branch);
  const status = p.ok(await p.wz(null, 'objective', '--status', ID));
  assert.deepEqual(status.data.packages.map(x => x.state), ['merged', 'merged']);
  assert.match(status.text, /m1: First; 2 of 2, you accepted it/);
  assert.deepEqual((await p.wz(null, 'state')).data.differences.filter(d => /unknown|strange/.test(d.kind)), []);
});
