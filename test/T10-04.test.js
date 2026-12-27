'use strict';
// R10-04: each objective names a goal of the owner. Work without one is listed, not refused.
const test = require('node:test'), assert = require('assert');
const { parseGoals } = require('../core/objectives.js');
const { withoutGoal } = require('../core/approval.js');
const { objectiveProject, contract, goals, json, ID, CONTRACT, GOALS } = require('./objective-project.js');

test('T10-04 the goals of the owner', () => {
  const faults = value => { try { parseGoals(json(value), 'goals'); return []; } catch (e) { return e.errors.map(x => x.message); } };
  assert.deepEqual(faults(goals), []);
  assert.deepEqual(faults({ ...goals, goals: [{ id: 'g-1', words: 'No measure yet' }, { id: 'g-2', words: 'x', measure: 'y', lookAgain: '2027-03-01' }] }), []);
  assert.deepEqual(faults({ ...goals, goals: [goals.goals[0], goals.goals[0]] }), ['goals: goals[1].id: "g-1" is already used']);
  assert.deepEqual(faults({ ...goals, goals: [{ id: 'g-1' }] }), ['goals: goals[0].words: is missing']);
});

test('T10-04 who has no goal', () => {
  const objective = (id, goal) => ({ id, contract: { goal } }), alone = (id, goal) => ({ package: id, objective: null, value: { goal } });
  const known = { goals: goals.goals, objectives: [objective('good', 'g-1'), objective('none', null), objective('gone', 'g-9'), { id: 'broken', contract: null }],
    packages: [alone('p-1', 'Faster start'), alone('p-2', ' '), { package: 'p-3', objective: 'good', value: { goal: '' } }] };
  assert.deepEqual(withoutGoal(known).map(o => `${o.kind} ${o.id}`), ['objective none', 'objective gone', 'package p-2']);
});

test('T10-04 a planted orphan is listed and blocks nothing', async t => {
  const p = await objectiveProject(t, { packages: { 'p-1': { goal: 'Faster start' }, 'p-2': {} } });
  const agreed = p.commit({ [GOALS]: json(goals), [CONTRACT]: json(contract()) });
  p.decide(agreed);
  const one = await p.status();
  assert.deepEqual(one.data.withoutGoal.map(o => o.id), ['p-2']);
  assert.equal(one.package['p-2'], true);
  assert.match(one.text, /Without a goal of the owner: 1\. This blocks nothing\n {2}package p-2/);

  p.decide(p.commit({ [CONTRACT]: json(contract(c => { c.goal = null; })) }));
  const both = await p.status();
  assert.deepEqual(both.data.withoutGoal.map(o => o.id), [ID, 'p-2']);
  assert.equal(both.objective[ID], true);
  const r = await p.check(ID);
  assert.deepEqual([r.exitCode, r.warnings.map(w => w.code)], [0, ['NO_GOAL', 'NO_PLAN']]);
});
