'use strict';
// R1-09: a single package is approved only by its file on the target branch; one of an objective by the contract and the border of its mandate.
const test = require('node:test'), assert = require('assert');
const packageFile = (id, more) => ({ schemaVersion: 1, id, title: id, component: 'app', goal: 'for the test', exclusions: [], source: null, acceptance: [{ id: 'a1', statement: 'works', proof: 'check:unit' }], needs: [], touches: [`${id}/**`],
  environment: [], size: 'S', priority: 50, approved: true, unattended: false, waitsFor: null, ...more });
const { objectiveProject, contract, plan, pack, goals, json, ID, CONTRACT, PLAN, GOALS } = require('./objective-project.js');
const at = id => `.wizzed/packages/${id}.json`;

test('T1-09 a single package needs its yes on the target branch', async t => {
  const p = await objectiveProject(t, { packages: { 'p-1': {}, 'p-2': { approved: false } } });
  // The same file with a yes on another branch, and a package that is only there.
  p.git('checkout', '-q', '-b', 'other');
  p.commit({ [at('p-2')]: json(packageFile('p-2')), [at('p-3')]: json(packageFile('p-3')) });
  const wanted = { 'p-1': true, 'p-2': '"approved" is not true on main', 'p-3': 'it is not on main' };
  assert.deepEqual((await p.status()).package, wanted);
  p.git('checkout', '-q', 'main'); p.git('merge', '-q', '--ff-only', 'other');
  assert.deepEqual((await p.status()).package, { 'p-1': true, 'p-2': true, 'p-3': true });
});

test('T1-09 a package of an objective is approved by the contract, inside the mandate only', async t => {
  const p = await objectiveProject(t);
  const agreed = p.commit({ [GOALS]: json(goals), [CONTRACT]: json(contract()), [at('p-1')]: json(packageFile('p-1')) });
  const planned = x => { x.contractCommit = agreed; x.milestones[1].packages = [pack('obj-1-p3', { touches: ['src/other/**'] }), pack('obj-1-p4', { class: 'protected' }), pack('p-1')]; };
  p.onBranch(`wz/obj/${ID}`, { [PLAN]: json(plan(planned)) });

  // Without the owner's yes to the contract nothing of it is approved, wherever the plan says so.
  const before = await p.status();
  for (const id of ['obj-1-p1', 'obj-1-p2', 'obj-1-p3', 'obj-1-p4']) assert.match(before.package[id], /the contract of obj-1 does not count: no decision of the owner accepts it/, id);

  p.decide(agreed);
  const after = (await p.status()).package;
  assert.equal(after['obj-1-p1'], true);
  assert.equal(after['obj-1-p2'], true);
  assert.match(after['obj-1-p3'], /"src\/other\/\*\*" is not inside the paths of the mandate/);
  assert.match(after['obj-1-p4'], /it is protected, and the mandate allows at most careful/);
  assert.match(after['p-1'], /its ID is used twice in this project/, 'nobody can say which one the yes meant');

  // A wider contract on the branch of the objective gives nothing.
  p.git('checkout', '-q', `wz/obj/${ID}`);
  p.commit({ [CONTRACT]: json(contract(c => { c.mandate.paths = ['**']; })) });
  assert.match((await p.status(ID)).package['obj-1-p3'], /is not inside the paths/);
});
