'use strict';
// The branch of an objective stays near the target branch (Spec 03, section 5, "Freshness"), and only the controller stores its plan.
const test = require('node:test'), assert = require('assert');
const { branchProject, refusal, P, BRANCH, PLAN, ID } = require('./objective-branch-project.js');

const DAY = 24 * 60 * 60 * 1000, planOf = p => JSON.parse(p.show(BRANCH, PLAN)), FRESH = `${ID}-fresh-1`;

test('objective: the target branch is merged in, and is due after a day', async t => {
  const p = await branchProject(t), started = Date.now();
  assert.deepEqual(await p.freshness().then(f => [f.behind, f.due]), [0, false]);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  p.commit({ 'other.txt': 'from somebody else\n' }, 'Other work');
  assert.deepEqual(await p.freshness().then(f => [f.behind, f.due]), [1, false]);
  const now = Date.now;
  Date.now = () => started + DAY + 60000;
  try { assert.equal((await p.freshness()).due, true); } finally { Date.now = now; }
  // `wz state` names the commit that somebody made straight on the target branch, and nothing more after it was merged in.
  const known = p.kinds(await p.wz(null, 'state'));
  assert.deepEqual(known, ['unexplained_commit -']);
  const before = p.head(), r = await p.refresh();
  assert.equal(r.state, 'merged');
  assert.deepEqual(p.parents(p.head()), [before, p.git('rev-parse', 'main')]);
  assert.equal(p.show(BRANCH, 'other.txt'), 'from somebody else');
  assert.equal(p.show(BRANCH, 'src/export/one.txt'), 'one');
  assert.deepEqual(await p.freshness().then(f => [f.behind, f.due]), [0, false]);
  assert.equal((await p.refresh()).state, 'fresh');
  assert.deepEqual(p.kinds(await p.wz(null, 'state')), known);
});

test('objective: a conflict with the target branch becomes a package at the front of the plan, which solves it', async t => {
  // What came from the target branch is careful and touches sign-in. The package that solves the conflict needs no security pass for it.
  const p = await branchProject(t, { profile: x => { x.classes.careful = ['src/export/theirs.txt']; } });
  await p.integrated(1, { 'src/export/base.txt': 'first\nsecond, ours\nthird\n' });
  p.commit({ 'src/export/base.txt': 'first\nsecond, theirs\nthird\n', 'src/export/theirs.txt': 'password\n' }, 'Other work');
  const merges = p.head(), r = await p.refresh();
  assert.deepEqual([r.state, r.package, r.files, r.faults], ['conflict', FRESH, ['src/export/base.txt'], []]);
  assert.deepEqual(p.parents(p.head()), [merges], 'only the plan changed');
  assert.equal(p.git('diff', '--name-only', merges, BRANCH), PLAN);
  const plan = planOf(p), [first] = plan.milestones[0].packages;
  assert.deepEqual([first.id, first.touches, plan.revision, plan.changes.at(-1).what], [FRESH, ['src/export/base.txt'], 2, `${FRESH} added`]);
  // Asked again, it does not make a second one.
  assert.equal((await p.refresh()).package, FRESH);
  assert.equal(planOf(p).revision, 2);

  const begin = await p.beginning(FRESH);
  assert.deepEqual(begin.files, ['src/export/base.txt']);
  assert.match(p.show(begin.commit, 'src/export/base.txt'), /<<<<<<<[^]*ours[^]*theirs[^]*>>>>>>>/);
  // Nobody explained the commit on the target branch, and it touches the files of this package: the owner says once that it is all right.
  const [strange] = (await p.wz(null, 'state')).data.differences;
  p.ok(await p.wz(null, 'state', '--answer', strange.key, 'set-aside'));
  const solved = await p.finished('', { 'src/export/base.txt': 'first\nsecond, both\nthird\n' }, { from: begin.commit, name: FRESH });
  assert.equal((await p.integrate(FRESH, solved)).state, 'in');
  assert.equal(p.show(BRANCH, 'src/export/base.txt'), 'first\nsecond, both\nthird');
  assert.deepEqual([(await p.freshness()).behind, (await p.refresh()).state], [0, 'fresh']);
  assert.deepEqual(p.kinds(await p.wz(null, 'state')), ['unexplained_commit -'], 'only the one on the target branch');
});

test('objective: both sides pass alone and fail together: a package, and the branch does not get the target branch', async t => {
  const p = await branchProject(t);
  await p.integrated(1, { 'src/export/one.txt': 'LEFT\n' });
  p.commit({ 'src/export/theirs.txt': 'RIGHT\n' }, 'Other work');
  const r = await p.refresh();
  assert.deepEqual([r.state, r.package, r.failed.map(f => f.check), r.faults], ['conflict', FRESH, ['unit'], []]);
  assert.equal(p.git('ls-tree', '--name-only', BRANCH, 'src/export/theirs.txt'), '');
  const begin = await p.beginning(FRESH);
  assert.deepEqual(begin.files, []);
  assert.match(begin.why, /unit ended with 1/);
  assert.equal(p.show(begin.commit, 'src/export/theirs.txt'), 'RIGHT');
});

test('objective: a target branch that fails by itself is not merged, and no package has to repair it', async t => {
  const p = await branchProject(t);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  p.commit({ 'src/export/theirs.txt': 'BROKEN\n' }, 'Other work');
  const before = p.head(), e = await refusal(() => p.refresh());
  assert.deepEqual([e.code, e.exitCode, p.head()], ['TARGET_BROKEN', 1, before]);
});

test('objective: the next revision of the plan is stored only if the check accepts it', async t => {
  const p = await branchProject(t), before = p.head(), next = planOf(p);
  next.revision = 2; next.changes.push({ revision: 2, at: '2026-12-27T10:00:00Z', what: 'fourth package gone', why: 'not needed' });
  const cut = structuredClone(next); cut.milestones[0].packages.pop();
  const wide = structuredClone(cut); wide.milestones[0].packages[0].touches = ['secret/**'];
  const { faults } = await p.savePlan(wide, 'x');
  assert.match(faults[0].message, /outside the mandate/);
  assert.equal(p.head(), before);
  const { commit } = await p.savePlan(cut, 'The fourth package is not needed');
  assert.equal(commit, p.head());
  assert.equal(p.git('diff', '--name-only', before, BRANCH), PLAN);
  assert.deepEqual(planOf(p), cut);
  assert.equal((await refusal(() => p.savePlan(cut, 'again'))).code, 'PLAN_OUTDATED');
  // The status reads the plan from the branch, and shows what stands there.
  assert.deepEqual(Object.keys((await p.status()).package), [P(1), P(2), P(3)]);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  await p.takeOut(P(1), 'a reason');
  await p.integrated(2, { 'src/export/two.txt': 'two\n' });
  let r = await p.status();
  assert.deepEqual(r.data.objectives[0].branch, { name: BRANCH, head: p.head(), integrated: [P(2)], takenOut: [{ package: P(1), why: 'a reason' }], untested: null, unknown: [] });
  assert.match(r.text, /wz\/obj\/obj-1: holds obj-1-p2\n    taken out: obj-1-p1, a reason/);
  assert.deepEqual(r.warnings, []);
  p.git('checkout', '-q', BRANCH); p.commit({ 'src/export/x.txt': 'x' }, 'Straight on the branch'); p.git('checkout', '-q', 'main');
  r = await p.status();
  assert.deepEqual([r.warnings.map(w => w.code), r.data.objectives[0].branch.unknown.map(c => c.message)], [['OBJECTIVE_CHANGED'], ['Straight on the branch']]);
});

test('objective: a conflict that no package may solve is told and stored nowhere, and is asked again when the cause is gone', async t => {
  const p = await branchProject(t), next = planOf(p), change = { revision: 2, at: '2026-12-27T10:00:00Z', what: 'a word', why: 'clearer' };
  next.revision = 2; next.changes.push(change); next.milestones[0].title = 'Ours';
  await p.savePlan(next, 'x');
  const theirs = JSON.parse(p.show('main', PLAN)); theirs.milestones[0].title = 'Theirs';
  const old = p.show('main', PLAN);
  p.commit({ [PLAN]: JSON.stringify(theirs, null, 2) }, 'The plan, changed by hand');
  const before = p.head(), r = await p.refresh();
  assert.deepEqual([r.state, r.files, p.head()], ['conflict', [PLAN], before]);
  assert.match(r.faults.map(x => x.message).join(), /outside the mandate/);
  p.commit({ [PLAN]: old }, 'Back again');
  assert.equal((await p.refresh()).state, 'merged');
  // Without a name for the commits nothing begins.
  p.git('config', '--unset', 'user.name'); p.git('config', '--unset', 'user.email'); p.git('config', 'user.useConfigOnly', 'true');
  assert.equal((await refusal(() => p.refresh())).code, 'NO_GIT_IDENTITY');
});
