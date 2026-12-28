'use strict';
// E3-07: a session that sees only contract and product answers each item. Planted: an item that is not met, although every check of the packages passes.
const { test } = require('node:test'), assert = require('assert');
const { milestoneProject, P, ID } = require('./milestone-project.js');

test('TE3-07 an unmet item that all package checks pass becomes a package, and after the repair the milestone is offered', async t => {
  const p = await milestoneProject(t, { files: { 'AGENTS.md': 'How we work\n' } });
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  p.say(a => { Object.assign(a.acceptance[1], { met: 'no', why: 'The sum is 3 and should be 4', how: 'node export, then added the rows' }); });
  const r = await p.look();
  assert.deepEqual([r.offered, r.package, r.faults, r.problems.map(x => [x.kind, x.id])], [false, `${ID}-m1-fix-1`, [], [['item', 'a2']]]);
  assert.ok(p.recordOf().checks.length && p.recordOf().checks.every(c => c.result === 'passed'), 'every check passes');
  assert.deepEqual(p.milestones(), [], 'nothing is offered');
  const [first] = p.planNow().milestones[0].packages;
  assert.equal(first.id, r.package);
  assert.match(first.goal, /The numbers are right.*The sum is 3 and should be 4.*node export/s);

  // What the session got: contract and product, and nothing that tells how it was made.
  const { task, rights, files, cwd, step } = p.asked[0];
  assert.deepEqual([rights, step], ['use', 'accept']);
  assert.ok(files.includes('src/export/one.txt') && !files.some(f => /^(\.git|\.wizzed)(\/|$)|^AGENTS\.md$/.test(f)), files.join(' '));
  assert.match(task, /I want to get my reports out/); assert.match(task, /"a2": The numbers are right/); assert.match(task, /Other formats/);
  for (const secret of [P(1), 'first plan', '"a3"', 'Title of']) assert.ok(!task.includes(secret), `the task names ${secret}`);
  assert.ok(!require('fs').existsSync(cwd), 'the copy is gone');

  p.say(() => {});
  await p.integrated(2, { 'src/export/two.txt': 'two\n' }, { name: r.package });
  const again = await p.look();
  assert.ok(again.offered, JSON.stringify(again.problems));
  assert.deepEqual(p.milestones(), [`wz/milestone/${ID}-m1 ${p.head()}`]);
});
