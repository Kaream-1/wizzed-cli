'use strict';
// R10-06: if reality leaves the plan, the plan is corrected and the reason kept: inside the mandate by wz, outside it by a proposal to the owner.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P, ID } = require('./objective-run-project.js');
const objective = require('../core/objective-branch.js');
const { broken } = require('../core/replan.js');

const file = (name, text = `${name}\n`) => ({ files: { [`src/export/${name}.txt`]: text } });
const deviates = { ...file('one'), message: 'Work\n\nDeviation: the menu has to know it too' };

test('R10-06 outside the mandate nothing changes before the owner says yes, and the yes counts for exactly this plan', async t => {
  const p = await objectiveRun(t, { list: [{}], work: [deviates, { files: { 'src/menu/a.txt': 'menu\n' } }] });
  p.be({ plan: [{ answer: p.proposal(list => { list[0].touches = ['src/export/**', 'src/menu/**']; }, { what: 'the menu belongs to it', why: 'nobody finds the export' }) }] });
  await p.loop();
  const [card] = (await p.cards()).open;
  assert.deepEqual([card.about, card.options.map(o => o.id), p.plan().revision], ['plan', ['allow', 'another-way', 'stop'], 1]);
  assert.match(card.question, /the menu belongs to it/);
  assert.match(card.proof.join('\n'), /nobody finds the export[\s\S]*"src\/menu\/\*\*" is not inside the paths of the mandate/);

  await p.answer(card.id, 'allow');
  const r = p.ok(await p.loop());
  assert.deepEqual([r.data.done, p.plan().revision, p.show('src/menu/a.txt')], [1, 2, 'menu']);
  assert.equal(p.agent.seen('plan').length, 1, 'what the owner allowed is not planned once more');
  assert.equal(p.plan().changes[1].why, 'nobody finds the export');
  // The mandate itself did not become wider: another text of the same package is outside again.
  const other = p.plan(); other.revision++; other.changes.push({ ...other.changes[1], revision: other.revision, at: new Date().toISOString() }); other.milestones[0].packages[0].goal = 'more';
  assert.match((await p.as(at => objective.savePlan(at, ID, other, 'x'))).faults.map(f => f.message).join(' '), /is outside the mandate/);
});

test('R10-06 a proposal is joined with a plan that moved on, and a goal that no plan reaches is a question about the requirement', async t => {
  const p = await objectiveRun(t, { list: [{}, {}], agreed: c => { c.mandate.maxReplans = 3; } });
  await p.start();
  const first = await p.corrects(P(1), {}, p.proposal(list => { list[0].touches = ['src/export/**', 'src/menu/**']; }));
  assert.equal(first.state, 'card');
  assert.equal((await p.corrects(P(2), {}, p.proposal(list => { list[1].goal = 'clearer'; }))).state, 'planned');
  await p.answer(first.card.id, 'allow');
  const card = (await p.cards()).answered.find(c => c.id === first.card.id), done = await p.corrects(P(1), { card });
  assert.deepEqual([done.state, done.tasks.length, p.plan().revision], ['planned', 0, 3]);
  assert.deepEqual(p.plan().milestones[0].packages.map(x => [x.goal, x.touches.length]), [['', 2], ['clearer', 1]]);

  const none = await p.corrects(P(2), {}, { possible: false, question: 'May the numbers be rounded?', why: 'the source has no more digits' });
  assert.deepEqual([none.card.about, none.card.question, none.card.options.map(o => o.id)], ['requirement', 'May the numbers be rounded?', ['another-way', 'stop']]);
});

test('R10-06 a milestone that was offered to the owner keeps its packages', async () => {
  const pack = id => ({ id, acceptance: [] }), milestones = (...first) => [{ id: 'm1', packages: first.map(pack) }, { id: 'm2', packages: [pack('late')] }], contract = { acceptance: [] };
  const faults = offered => broken(milestones('a'), milestones('a', 'b'), contract, new Set(), new Set(), offered).map(f => f.message).join(' ');
  assert.match(faults(['m1']), /the milestone m1 was offered to the owner, so it keeps its packages/);
  assert.equal(faults(['m2']) + faults([]), '');
});
