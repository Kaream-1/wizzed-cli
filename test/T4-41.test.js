'use strict';
// R4-41: at a milestone every criterion of every package has proof for exactly its commit. Planted: a later package breaks a criterion of an earlier one without
// touching its files, and its own checks all pass.
const { test } = require('node:test'), assert = require('assert');
const { milestoneProject, P, ID } = require('./milestone-project.js');
const { pack, criterion } = require('./objective-project.js');

const one = { id: 'a1', statement: 'The sum is right', proof: 'check:sum' };
const SUM = `process.exit(require('fs').existsSync('src/export/two.txt') && require('fs').readFileSync('src/export/two.txt', 'utf8').includes('BREAK') ? 1 : 0)`;
const project = (t, more) => milestoneProject(t, {
  packages: [pack(P(1), { acceptance: [one, { id: 'seen', statement: 'It reads well', proof: 'session' }], touches: ['src/export/one.txt'] }), pack(P(2), { acceptance: [criterion('a2')], touches: ['src/export/two.txt'] })],
  // The check looks only at changes of the first file, as its profile says, so nothing asks it about the second one.
  profile: x => { x.checks.push({ ...x.checks[0], id: 'sum', run: [process.execPath, '-e', SUM], when: ['src/export/one.txt'], stage: 'full' }); }, ...more });

test('T4-41 a later package breaks an earlier criterion without touching its files: it is open again, and its repair comes first', async t => {
  const p = await project(t);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' }, { message: 'Deviation (goal): only the sum\nWhy: more is not needed\nEffect: none' });
  await p.integrated(2, { 'src/export/two.txt': 'BREAK\n' });
  assert.deepEqual(await p.states(), { [P(1)]: 'in', [P(2)]: 'in' }, 'both were finished, reviewed and merged');

  const head = p.head(), r = await p.look(), record = p.recordOf(), result = Object.fromEntries(record.criteria.map(c => [`${c.package}/${c.id}`, c.result]));
  assert.deepEqual([r.offered, p.milestones(), p.asked.length, record.commit], [false, [], 0, head]);
  assert.deepEqual(result, { [`${P(1)}/a1`]: 'failed', [`${P(1)}/seen`]: 'not_repeated', [`${P(2)}/a2`]: 'passed' });
  assert.deepEqual(r.problems.map(x => [x.kind, x.id]), [['check', 'sum'], ['criterion', `${P(1)}/a1`]]);
  assert.equal(r.problems[1].message, `${P(1)} is open again: "The sum is right" does not hold any more (check:sum)`);
  const [repair] = p.planNow().milestones[0].packages;
  assert.deepEqual([repair.id, repair.touches, repair.acceptance[1]], [r.package, ['src/export/one.txt', 'src/export/two.txt'], { id: 'criterion-2', statement: `${P(1)}/a1 holds again: "The sum is right" does not hold any more (check:sum)`, proof: 'check:sum' }]);

  // After the repair every criterion was looked at once more, at the new commit.
  await p.integrated(3, { 'src/export/two.txt': 'two\n' }, { name: r.package });
  const again = await p.look(), after = p.recordOf();
  assert.ok(again.offered, JSON.stringify(again.problems));
  assert.equal(after.commit, p.head());
  assert.deepEqual(after.criteria.filter(c => c.proof === 'check:sum').map(c => [c.package, c.result]).sort(), [[r.package, 'passed'], [r.package, 'passed'], [P(1), 'passed']].sort());
  assert.match(after.warnings.find(w => w.code === 'CRITERION_NOT_PROVEN').message, new RegExp(`: ${P(1)}/seen$`));

  // The page tells it, together with what the package left.
  const page = p.ok(await p.wz(null, 'objective', '--page', ID));
  assert.match(page.text, /Criteria of the packages, proven again at this commit: 4 of 5/);
  assert.match(page.text, /Deviations: 1\n[^\n]*obj-1-p1 leaves the goal of the package: only the sum\n[^\n]*Why: more is not needed\. Effect: none\. Allowed by: the mandate/);
});

test('T4-41 a check that cannot run at the milestone proves nothing any more, and that is said', async t => {
  const p = await project(t, { packages: [pack(P(1), { acceptance: [criterion('a1'), { ...criterion('a2'), proof: 'check:tool' }], touches: ['src/export/one.txt'] })] });
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  p.withTool(false);
  await p.look();
  assert.deepEqual(p.recordOf().criteria.map(c => [c.id, c.result]), [['a1', 'passed'], ['a2', 'not_run']]);
  assert.match(p.recordOf().warnings.find(w => w.code === 'CRITERION_NOT_PROVEN').message, new RegExp(`No command proved these criteria at this commit: ${P(1)}/a2$`));
});
