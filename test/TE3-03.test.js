'use strict';
// E3-03: inside the mandate packages are added, split, moved and dropped without a question, and the reason is kept.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P } = require('./objective-run-project.js');
const { pack } = require('./objective-project.js');

const file = (name, text = `${name}\n`) => ({ files: { [`src/export/${name}.txt`]: text } }), NEW = 'obj-1-total';
const ids = plan => plan.milestones.flatMap(m => m.packages.map(p => p.id));

test('E3-03 a missing step is added while the loop runs, and nobody is asked', async t => {
  const p = await objectiveRun(t, { list: [{}, {}, {}], work: [{ ...file('one'), message: 'Work\n\nDeviation: nothing counts the total that this needs' }, file('total'), file('one', 'one with total\n'), file('two'), file('three')] });
  p.be({ plan: [{ answer: p.proposal(list => { list[0].needs = [NEW]; list.unshift(pack(NEW)); }, { what: 'the total comes first', why: 'one.txt needs it' }) }] });
  const r = p.ok(await p.loop());
  assert.deepEqual([r.data.done, r.data.of, r.data.cards, r.data.replanned.sort()], [4, 4, [], [P(1), NEW].sort()], 'one step more than three is a third, and no growth to ask about (T4-39)');
  assert.deepEqual(r.data.integrated, [NEW, P(1), P(2), P(3)], 'the new step comes before the package that waits for it');
  assert.equal(p.show('src/export/one.txt'), 'one with total');
  const { revision, changes } = p.plan();
  assert.equal(revision, 2);
  assert.deepEqual([changes[1].what, changes[1].why], ['the total comes first', 'one.txt needs it']);
  assert.match(p.agent.seen('plan')[0].input, /nothing counts the total that this needs/, 'the session that plans knows why');
  assert.match(p.agent.seen('session')[2].input, /the total comes first/, 'and the next session of the package knows what changed');
  assert.equal(p.agent.seen('plan').length, 1);
});

test('E3-03 packages are split, moved and dropped', async t => {
  const p = await objectiveRun(t, { list: [{}, {}, {}] });
  await p.start();
  const r = await p.corrects(P(2), {}, p.proposal(list => { const [one, two] = list; list.splice(0, 3, { ...two, id: 'obj-1-p2a' }, { ...two, id: 'obj-1-p2b', needs: ['obj-1-p2a'] }, one); }));
  assert.equal(r.state, 'planned');
  assert.deepEqual(ids(p.plan()), ['obj-1-p2a', 'obj-1-p2b', P(1)]);
  assert.deepEqual(r.changed.sort(), [P(2), 'obj-1-p2a', 'obj-1-p2b', P(3)].sort());

  // What was used once does not come back as something else.
  const again = await p.corrects(P(1), {}, p.proposal(list => { list.length = 1; list[0] = { ...list[0], id: P(3) }; }));
  assert.equal(again.state, 'card');
  assert.match(again.card.proof.join(' '), /the ID obj-1-p3 was used before/);
  assert.equal(again.tasks.length, 2, 'the session gets a second try');
  assert.match(again.tasks[1], /the ID obj-1-p3 was used before/);
});

test('E3-03 a new plan cannot change what is finished, weaken a proof, or leave everything as it is', async t => {
  const p = await objectiveRun(t, { work: [file('one'), file('two')] });
  await p.start();
  p.ok(await p.run(P(1)));
  const commit = (await p.see()).state.packages.get(P(1)).at.commit;
  await p.as(at => require('../core/objective-branch.js').integrate(at, 'obj-1', P(1), commit));
  const why = async change => { const r = await p.corrects(P(2), {}, p.proposal(change)); assert.equal(r.state, 'card'); return r.card.proof.join(' '); };
  assert.match(await why(list => { list[0].goal = 'another'; list[1].goal = 'another'; }), /obj-1-p1 is finished or in work elsewhere, so it stays as it is/);
  assert.equal(p.plan().revision, 1, 'nothing was stored');
});

test('E3-03 the proof that the owner agreed to stays, and a stopped package has to change', async t => {
  const p = await objectiveRun(t, { agreed: c => { c.mandate.maxReplans = 9; } });
  await p.start();
  const why = async change => { const r = await p.corrects(P(2), {}, p.proposal(change)); assert.equal(r.state, 'card'); return r.card.proof.join(' '); };
  assert.match(await why(list => { for (const x of list) x.acceptance[0].proof = 'session'; }), /no package proves a1 by check:unit any more/);
  assert.match(await why(() => {}), /nothing in the plan changes/);
  assert.match(await why(list => { list[0].goal = 'another'; }), /obj-1-p2 stays as it is, so it would stop again/);
});
