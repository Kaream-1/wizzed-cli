'use strict';
// E3-06: a package that breaks the branch of an objective is taken out by a new commit, and is repaired.
const test = require('node:test'), assert = require('assert');
const journal = require('../core/journal.js');
const { branchProject, refusal, P, BRANCH } = require('./objective-branch-project.js');

const LEFT = { 'src/export/one.txt': 'LEFT\n' }, RIGHT = { 'src/export/two.txt': 'RIGHT\n' };

test('TE3-06 two packages that fail only together: the second is taken out by a new commit, repaired, and comes in whole', async t => {
  const p = await branchProject(t);
  // Both begin at the same state, and both pass alone.
  const one = await p.finished(1, LEFT), two = await p.finished(2, { ...RIGHT, 'src/export/more.txt': 'more\n' });
  assert.equal((await p.integrate(P(1), one)).state, 'in');
  const before = p.head(), r = await p.integrate(P(2), two);
  assert.equal(r.state, 'out');
  assert.deepEqual(r.failed.map(f => f.check), ['unit']);
  // A new commit after the merge: nothing is rewritten, and the files are as before.
  assert.equal(r.commit, p.head());
  const [merge] = p.parents(p.head());
  assert.deepEqual(p.parents(merge), [before, two]);
  assert.equal(p.tree(BRANCH), p.tree(before));
  assert.match(p.git('log', '-1', '--format=%B', BRANCH), new RegExp(`^Take obj-1-p2 out of obj-1\\n\\nThis reverts commit ${merge}\\.\\n\\nBecause: unit ended with 1`));
  assert.deepEqual(await p.states(), { [P(1)]: 'in', [P(2)]: 'out' });
  assert.deepEqual(p.kinds(await p.wz(null, 'state')), [], 'wz state knows both commits');

  // The old commit again brings nothing, because Git takes it for known.
  assert.equal((await refusal(() => p.integrate(P(2), two))).code, 'STARTS_BEFORE_REMOVAL');
  const begin = await p.beginning(P(2));
  assert.deepEqual(begin.files, []);
  assert.match(begin.why, /^unit ended with 1/, 'the session of the repair gets the failure');
  assert.equal(p.show(begin.commit, 'src/export/one.txt'), 'LEFT');
  assert.equal(p.show(begin.commit, 'src/export/two.txt'), 'RIGHT');
  const repaired = await p.finished(2, { 'src/export/two.txt': 'fits now\n' }, { from: begin.commit }), last = await p.integrate(P(2), repaired);
  assert.equal(last.state, 'in');
  assert.equal(p.show(BRANCH, 'src/export/two.txt'), 'fits now');
  assert.equal(p.show(BRANCH, 'src/export/more.txt'), 'more', 'also what the repair did not touch');
  assert.deepEqual(await p.states(), { [P(1)]: 'in', [P(2)]: 'in' });
  assert.deepEqual(p.kinds(await p.wz(null, 'state')), []);
});

test('TE3-06 with a package go those that need it and those that stand on its lines', async t => {
  const p = await branchProject(t, { planned: x => { x.milestones[0].packages[1].needs = [P(1)]; } }), start = p.head();
  await p.integrated(1, { 'src/export/base.txt': 'first\nsecond, new\nthird\n' });
  await p.integrated(2, { 'src/export/two.txt': 'two\n' });
  await p.integrated(3, { 'src/export/base.txt': 'first\nsecond, newer\nthird\n' });
  await p.integrated(4, { 'src/export/four.txt': 'four\n' });
  const r = await p.takeOut(P(1), 'a later check says it is wrong');
  assert.deepEqual(r.taken, [P(3), P(2), P(1)], 'the newest first, and the fourth stays');
  assert.deepEqual(await p.states(), { [P(1)]: 'out', [P(2)]: 'out', [P(3)]: 'out', [P(4)]: 'in' });
  assert.equal(p.git('diff', '--name-only', start, BRANCH), 'src/export/four.txt');
  assert.equal(p.git('rev-list', '--count', '--no-merges', '--first-parent', `${start}..${BRANCH}`), '3', 'one commit for each');
  assert.match((await p.beginning(P(3))).why, /^it stands on obj-1-p1, which was taken out: a later check says it is wrong$/);
  assert.equal((await refusal(() => p.takeOut(P(1), 'again'))).code, 'NOT_INTEGRATED');
});

test('TE3-06 a removal that leaves the rest broken takes the newest later ones too, and nothing moves before a state works', async t => {
  // "unit" fails without a text that says BASE as soon as one says ON-TOP, although no list says that they belong together.
  const p = await branchProject(t, { profile: x => { const run = x.checks[0].run; run[2] = run[2].replace('|| all.includes(\'BROKEN\')', '|| all.includes(\'BROKEN\') || (all.includes(\'ON-TOP\') && !all.includes(\'BASE\'))'); } });
  await p.integrated(1, { 'src/export/one.txt': 'BASE\n' });
  await p.integrated(2, { 'src/export/two.txt': 'two\n' });
  await p.integrated(3, { 'src/export/three.txt': 'ON-TOP\n' });
  assert.deepEqual((await p.takeOut(P(1), 'wrong')).taken, [P(3), P(1)]);
  assert.deepEqual(await p.states(), { [P(1)]: 'out', [P(2)]: 'in', [P(3)]: 'out' });
});

test('TE3-06 a check that cannot run says nothing about a package: the next step finishes it first', async t => {
  const p = await branchProject(t), one = await p.finished(1, LEFT), two = await p.finished(2, RIGHT);
  p.withTool(false);
  const e = await refusal(() => p.integrate(P(1), one));
  assert.deepEqual([e.code, e.exitCode], ['CHECK_NOT_RUN', 4]);
  assert.match(e.message, /could not be tried together: tool/);
  const waiting = p.head();
  assert.equal((await p.look()).untested.package, P(1));
  assert.equal((await refusal(() => p.integrate(P(2), two))).code, 'CHECK_NOT_RUN', 'nothing is built on a state that nobody tried');
  assert.equal(p.head(), waiting);
  p.withTool(true);
  assert.equal((await p.integrate(P(2), two)).state, 'out');
  assert.deepEqual(await p.states(), { [P(1)]: 'in', [P(2)]: 'out' });
});

test('TE3-06 a wz that ends at any point leaves nothing that the next one takes for foreign or for tested', async t => {
  const p = await branchProject(t), one = await p.finished(1, LEFT), two = await p.finished(2, RIGHT), append = journal.append;
  // Ends the integration directly before or after an entry of the journal, as a loss of power would.
  const cut = async (work, wanted, after) => {
    journal.append = async (where, entry) => { const hit = wanted(entry); if (hit && !after) throw new Error('power lost'); await append(where, entry); if (hit) throw new Error('power lost'); };
    try { await assert.rejects(work, /power lost/); } finally { journal.append = append; }
  };
  const moveOf = (kind, phase) => e => e.action === 'objective' && e.phase === phase && e.result.kind === kind;
  const start = p.head();
  // The commit stands in the journal, and the branch did not move yet.
  await cut(() => p.integrate(P(1), one), moveOf('integrate', 'intent'), true);
  assert.equal(p.head(), start);
  assert.equal((await p.look()).foreign, null);
  assert.deepEqual(await p.states(), {});
  // The branch moved, and the journal does not say so yet.
  await cut(() => p.integrate(P(1), one), moveOf('integrate', 'result'), false);
  assert.notEqual(p.head(), start);
  let now = await p.look();
  assert.deepEqual([now.foreign, now.untested.package, now.unfinished.package], [null, P(1), P(1)]);
  assert.deepEqual(p.kinds(await p.wz(null, 'state')), []);
  // Between the merge and its checks: the second one goes in, and the next step takes it out before it does its own work.
  await cut(() => p.integrate(P(2), two), e => e.package === P(2) && moveOf('integrate', 'result')(e), true);
  assert.deepEqual(await p.states(), { [P(1)]: 'in', [P(2)]: 'in' });
  const r = await p.integrate(P(1), one);
  assert.deepEqual([r.state, r.warnings.map(w => w.code)], ['in', ['TAKEN_OUT']]);
  now = await p.look();
  assert.deepEqual([now.foreign, now.untested, now.unfinished], [null, null, null]);
  assert.deepEqual(await p.states(), { [P(1)]: 'in', [P(2)]: 'out' });
  assert.equal(p.git('ls-tree', '--name-only', BRANCH, 'src/export/two.txt'), '');
});

test('TE3-06 a package that does not fit moves nothing, and begins again at its work with the marks of the conflict', async t => {
  const p = await branchProject(t), one = await p.finished(1, { 'src/export/base.txt': 'first\nsecond, one\nthird\n' }), two = await p.finished(2, { 'src/export/base.txt': 'first\nsecond, two\nthird\n' });
  await p.integrate(P(1), one);
  const before = p.head(), r = await p.integrate(P(2), two);
  assert.deepEqual([r.state, r.files, p.head()], ['conflict', ['src/export/base.txt'], before]);
  const begin = await p.beginning(P(2), two);
  assert.deepEqual([begin.files, p.parents(begin.commit)], [['src/export/base.txt'], [two, before]]);
  assert.match(p.show(begin.commit, 'src/export/base.txt'), /<<<<<<<[^]*second, two[^]*=======[^]*second, one[^]*>>>>>>>/);
  const solved = await p.finished(2, { 'src/export/base.txt': 'first\nsecond, both\nthird\n' }, { from: begin.commit });
  assert.equal((await p.integrate(P(2), solved)).state, 'in');
  assert.equal(p.show(BRANCH, 'src/export/base.txt'), 'first\nsecond, both\nthird');
});
