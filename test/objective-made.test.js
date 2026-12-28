'use strict';
// A package that wz makes itself (Spec 03, sections 5 and 6) is finished only if a check proves it, like every other package. So each gets one, also where no
// check fits to its files or to what it has to repair.
const { test } = require('node:test'), assert = require('assert');
const { branchProject, ID } = require('./objective-branch-project.js');
const objective = require('../core/objective-branch.js');

const made = p => JSON.parse(p.show(`wz/obj/${ID}`, `.wizzed/objectives/${ID}/plan.json`)).milestones[0].packages[0];
const ask = p => p.as(null, at => objective.addFirst(at, ID, 'm1', { title: 'Repair', goal: 'It is right', acceptance: [{ id: 'returned', statement: 'It is right', proof: null }], touches: [] }, 'a test'));

test('objective: a conflict in files that no check looks at, and a repair that only a session can judge', async t => {
  const p = await branchProject(t, { agreed: c => { c.mandate.paths.push('notes.txt'); }, files: { 'notes.txt': 'first\nsecond\nthird\n' }, planned: x => { x.milestones[0].packages.pop(); x.milestones[0].packages[0].touches.push('notes.txt'); } });
  await p.integrated(1, { 'notes.txt': 'first\nours\nthird\n' });
  p.commit({ 'notes.txt': 'first\ntheirs\nthird\n' }, 'Other work');
  const r = await p.refresh();
  assert.deepEqual([r.state, r.files, r.faults], ['conflict', ['notes.txt'], []]);
  assert.deepEqual([made(p).id, made(p).acceptance.map(a => a.proof)], [r.package, ['check:unit']]);

  const second = await ask(p);
  assert.deepEqual([second.faults, made(p).id, made(p).acceptance.map(a => a.proof)], [[], second.package, ['check:unit']]);
});

test('objective: a milestone without any check cannot take such a package, and says so', async t => {
  const p = await branchProject(t, { planned: x => { for (const pack of x.milestones[0].packages) for (const a of pack.acceptance) a.proof = 'session'; } }), before = p.head();
  const { faults } = await ask(p);
  assert.match(faults[0].message, /no check proves anything in this milestone/);
  assert.equal(p.head(), before, 'nothing was stored');
});
