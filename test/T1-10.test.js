'use strict';
// R1-10: a package waits until every package it needs is finished: integrated into the branch of the same objective, or accepted and merged into
// the target branch. A finished, accepted or rejected package is not offered again.
const test = require('node:test'), assert = require('assert');
const { branchProject, P, PLAN, BRANCH } = require('./objective-branch-project.js');
const { contract, plan, pack, criterion, json } = require('./objective-project.js');
const fs = require('fs'), path = require('path');
const { stateProject, NAME } = require('./state-project.js');
const checks = require('../core/check.js');
const { see } = require('../core/scheduler.js');

const offered = async p => (await p.as(null, see)).offered.map(o => `${o.kind} ${o.package}`);
const stateOf = async (p, n) => (await p.as(null, see)).packages.find(x => x.package === P(n));
const only = change => p => { p.milestones[0].packages[1].needs = [P(1)]; p.milestones[0].packages[2].needs = [P(2)]; p.milestones[0].packages.length = 3; change?.(p); };

test('T1-10 a chain of three: only the first is offered, then the next one', async t => {
  const p = await branchProject(t, { planned: only() });
  assert.deepEqual(await offered(p), [`new ${P(1)}`]);
  const third = await stateOf(p, 3);
  assert.equal(third.state, 'waiting');
  assert.deepEqual(third.waits, [P(2)]);

  const commit = await p.finished(1, { 'src/export/one.txt': 'one' });
  assert.deepEqual(await offered(p), [`integrate ${P(1)}`], 'ready and reviewed, but not integrated: the second one still waits');
  assert.equal((await stateOf(p, 2)).state, 'waiting');

  assert.equal((await p.integrate(P(1), commit)).state, 'in');
  assert.deepEqual(await offered(p), [`new ${P(2)}`]);
  assert.equal((await stateOf(p, 1)).state, 'integrated');

  await p.takeOut(P(1), 'a later check failed');
  assert.deepEqual(await offered(p), [`repair ${P(1)}`], 'taken out: it is repaired, and the second one waits again');
});

test('T1-10 the order of what can start: priority, then the longest chain', async t => {
  const p = await branchProject(t, { planned: x => { const [a, b, c, d] = x.milestones[0].packages; a.priority = b.priority = c.priority = 50; d.priority = 90; c.needs = [P(2)]; } });
  assert.deepEqual(await offered(p), [`new ${P(4)}`, `new ${P(2)}`, `new ${P(1)}`]);
});

test('T1-10 nothing is offered from a plan that the check refuses, and nothing that waits for something else', async t => {
  const p = await branchProject(t, { planned: x => { x.milestones[0].packages[0].waitsFor = 'the owner (an account)'; } });
  assert.ok(!(await offered(p)).includes(`new ${P(1)}`));
  assert.ok((await offered(p)).includes(`new ${P(2)}`));
  const q = await branchProject(t, { planned: x => { x.milestones[0].packages[0].size = 'L'; }, start: false });
  assert.deepEqual(await offered(q), []);
  assert.match((await stateOf(q, 2)).why[0], /has faults: .*larger than M/);
  assert.ok(PLAN);
});

test('T1-10 a need from another objective: finished is not enough, the owner accepts its milestone and it is merged', async t => {
  const both = { acceptance: [criterion('a1'), criterion('a2')] }, NEXT = 'obj-2-p1';
  const p = await branchProject(t, { planned: x => { x.milestones[0].packages = [pack(P(1), both)]; } });
  const theirs = plan(x => { x.objective = 'obj-2'; x.milestones[0].packages = [pack(NEXT, { ...both, needs: [P(1)] })]; });
  const agreed = p.commit({ '.wizzed/objectives/obj-2/contract.json': json(contract(c => { c.id = 'obj-2'; })), '.wizzed/objectives/obj-2/plan.json': json(theirs) }, 'a second objective');
  p.decide(agreed, { details: { objective: 'obj-2' } });
  const next = async () => { const x = (await p.as(null, see)).packages.find(q => q.package === NEXT); return [x.state, x.waits, x.kind]; };
  assert.deepEqual(await next(), ['waiting', [P(1)], null]);

  await p.integrated(1, { 'src/export/one.txt': 'one' });
  assert.deepEqual(await next(), ['waiting', [P(1)], null], 'on the branch of its own objective only');
  p.decide(p.head(), { type: 'milestone', details: { objective: 'obj-1', milestone: 'm1' } });
  assert.deepEqual(await next(), ['waiting', [P(1)], null], 'accepted, but not in the target branch');
  p.git('merge', '-q', '--no-ff', '-m', 'Merge the milestone', BRANCH);
  assert.deepEqual(await next(), ['ready', [], 'new']);
  assert.equal((await stateOf(p, 1)).state, 'merged');
});

test('T1-10 one package in each state, each with a file of its own: only what is open is offered', async t => {
  const ids = ['new', 'needs', 'busy', 'open', 'done', 'yes', 'no', 'back', 'landed', 'draft', 'after'].map(n => `p-${n}`), more = { 'p-needs': { needs: ['p-done'] }, 'p-after': { needs: ['p-landed'] }, 'p-draft': { approved: false } };
  const p = await stateProject(t, { packages: Object.fromEntries(ids.map(id => [id, more[id] ?? {}])) }), place = p.at('records', 'decisions', NAME);
  let number = 0;
  const decide = (id, commit, decision) => {
    fs.mkdirSync(place, { recursive: true });
    fs.writeFileSync(path.join(place, `${++number}.json`), JSON.stringify({ schemaVersion: 1, type: 'change', project: NAME, package: id, commit, class: 'ordinary', decision, by: 'owner', qualifiedReviewer: null, reason: decision === 'accept' ? '' : 'not like this', at: new Date().toISOString(), secondsOnPage: 40, details: {} }));
  };
  const to = async (id, how) => { const r = await p.work(id, { merge: false, ...how }); p.git('checkout', '-q', 'main'); return r; };
  await to('p-done');
  for (const [id, decision] of [['p-yes', 'accept'], ['p-no', 'reject'], ['p-back', 'return']]) decide(id, (await to(id)).sha, decision);
  const { branch, sha } = await to('p-landed'); decide('p-landed', sha, 'accept');
  p.git('merge', '-q', '--no-ff', '-m', 'Merge p-landed', branch);
  await to('p-open', { names: null });
  await to('p-busy', { release: false, names: null });

  const seen = await see(await checks.present(p.cwd)), states = Object.fromEntries(seen.packages.map(x => [x.package, x.state]));
  assert.deepEqual(states, { 'p-new': 'ready', 'p-needs': 'waiting', 'p-busy': 'building', 'p-open': 'building', 'p-done': 'finished', 'p-yes': 'accepted', 'p-no': 'rejected', 'p-back': 'building', 'p-landed': 'merged', 'p-draft': 'proposed', 'p-after': 'ready' });
  assert.deepEqual(seen.offered.map(o => `${o.kind} ${o.package}`).sort(), ['go-on p-back', 'go-on p-open', 'new p-after', 'new p-new']);
});
