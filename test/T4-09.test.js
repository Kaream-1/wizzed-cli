'use strict';
// R4-09: usage by other sessions counts as used, because plan limits are shared.
const test = require('node:test'), assert = require('assert');
const { AGENT, PROJECT, reading, device } = require('./budget-ledger.js');
const { fakeAgent } = require('./fake-agent.js');
const budget = require('../core/budget.js');
const { run } = require('../core/session.js');

const BUILD = { step: 'build', model: 'm', unattended: true, project: PROJECT };

test('T4-09 the reading is raised from outside during a run: the session ends, although it used nothing itself', async t => {
  const { every } = budget.LIMITS; budget.LIMITS.every = 300; t.after(() => { budget.LIMITS.every = every; });
  const agent = fakeAgent(t, { usage: 20, session: { hang: true, end: null } });
  const going = run(agent.options());
  while (agent.seen('usage').length < 3) await new Promise(r => setTimeout(r, 50));
  agent.be({ usage: 96, session: { hang: true, end: null } });
  const r = await going;
  assert.deepEqual([r.outcome, r.exitCode], ['stopped', 6]);
  assert.match(r.reason, /five-hour window: 96 % used/);
});

test('T4-09 between two sessions the use of others counts against the windows, but not against the share of wz', async t => {
  const d = device(t, { weeklySharePercent: 10, ownerSharePercent: 30 });
  await budget.settle(AGENT, await budget.reserve(AGENT, reading(0, 20), BUILD), reading(2, 23, 1));
  await budget.look(AGENT, reading(50, 60, 2), BUILD);
  assert.equal(d.spent(), 3);
  await assert.rejects(budget.look(AGENT, reading(50, 68, 2), BUILD), /stay free for you: 68 % used/);
});

test('T4-09 what two sessions of wz use side by side counts once, and what others use beside them counts too', async t => {
  const d = device(t, { weeklySharePercent: 50 });
  const one = await budget.reserve(AGENT, reading(0, 10), BUILD), two = await budget.reserve(AGENT, reading(0, 10, 0.1), BUILD);
  await budget.settle(AGENT, one, reading(6, 14, 1));
  await budget.settle(AGENT, two, reading(9, 17, 2));
  assert.equal(d.spent(), 7);
  // A reading that comes late is no step back.
  const three = await budget.reserve(AGENT, reading(9, 17, 3), BUILD);
  await budget.settle(AGENT, three, reading(9, 15, 2.5));
  assert.deepEqual([d.spent(), d.ledger().week.used, d.ledger().holds], [7, 17, []]);
});

test('T4-09 a window that began again, another account, and a reset that is named a little differently', async t => {
  const d = device(t, { weeklySharePercent: 50 });
  await budget.settle(AGENT, await budget.reserve(AGENT, reading(80, [40, 3]), BUILD), reading([4, 10], [2, 171], 6));
  assert.deepEqual([d.spent(), d.ledger().past[0]], [2, { step: 'build', model: 'm', five: 4, week: 2 }]);
  await budget.settle(AGENT, await budget.reserve(AGENT, reading([4, 10], [2, 171], 6), BUILD), reading([5, 10.001], [3, 171.001], 7));
  assert.equal(d.spent(), 3);
  // Another account signs in and has used 60 % already. That was not wz.
  await budget.settle(AGENT, await budget.reserve(AGENT, reading([5, 10], [3, 171], 7), BUILD), reading([30, 11], [60, 90], 8));
  assert.equal(d.spent(), 0);
  await budget.settle(AGENT, await budget.reserve(AGENT, reading([5, 10], [3, 171], 9), BUILD), reading([6, 10], [4, 171], 9.5));
  assert.equal(d.ledger().weeks.find(w => w.spent > 0).spent, 4, 'the first account keeps its count');
});
