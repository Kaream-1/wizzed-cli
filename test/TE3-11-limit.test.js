'use strict';
// E3-11 and Spec 03, section 5: a milestone that waits for the owner holds back what comes after it, and a rejected one stops its objective.
const { test } = require('node:test'), assert = require('assert');
const { milestoneProject, P, ID } = require('./milestone-project.js');
const { pack } = require('./objective-project.js');
const { here } = require('./owner.js');

test('TE3-11 nothing of a further milestone begins while too many wait; a branch that moved is not accepted; a no stops the objective', async t => {
  const both = ['a1', 'a2'].map(id => ({ id, statement: 'works', proof: 'check:unit' }));
  const p = await milestoneProject(t, { profile: x => { x.limits.undecided = 1; }, packages: [pack(P(1), { acceptance: both })], planned: x => { Object.assign(x.milestones[1], { detail: 'full', packages: [pack(P(2), { acceptance: [{ id: 'a3', statement: 'works', proof: 'owner' }] })] }); } });
  const next = async () => p.ok(await p.wz(null, 'next')), decide = (...words) => p.wz(null, 'objective', '--decide', ID, ...words);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  let n = await next();
  assert.deepEqual([n.data.offered.map(o => o.package), n.data.toLook, n.data.toDecide], [[P(2)], [], []]);
  assert.ok((await p.look()).offered);
  n = await next();
  assert.deepEqual([n.data.offered, n.data.waiting.map(w => w.package), n.data.toDecide.map(d => d.milestone)], [[], [P(2)], ['m1']]);
  assert.match(n.data.waiting[0].why[0], /1 milestone waits for your decision, and the profile allows 1/);

  here(t);
  const branch = `wz/milestone/${ID}-m1`, commit = p.git('rev-parse', branch);
  p.git('update-ref', `refs/heads/${branch}`, p.git('rev-parse', 'main'));
  assert.equal((await decide('accept')).errors[0].code, 'MILESTONE_MOVED');
  p.git('update-ref', `refs/heads/${branch}`, commit);
  p.ok(await decide('reject', '--reason', 'not-wanted: we sell something else now'));
  n = await next();
  assert.deepEqual([n.data.offered, n.data.waiting.map(w => w.state)], [[], ['blocked']]);
  const status = p.ok(await p.wz(null, 'objective', '--status', ID));
  assert.deepEqual([status.data.objectives[0].state, status.data.objectives[0].milestones[0].offer.state], ['rejected', 'rejected']);
});
