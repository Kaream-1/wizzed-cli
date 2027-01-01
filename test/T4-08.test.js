'use strict';
// R4-08: the run stops when its share is used, at 90 % of the 5-hour window or at 95 % of the weekly window, whichever is first.
const test = require('node:test'), assert = require('assert');
const { AGENT, PROJECT, at, reading, device, ledgerOf } = require('./budget-ledger.js');
const { fakeAgent, REPORT } = require('./fake-agent.js');
const { fakeIsolation } = require('./fake-isolation.js');
const budget = require('../core/budget.js');
const { run } = require('../core/session.js');

const BUILD = { step: 'build', model: 'm' }, ALONE = { ...BUILD, unattended: true, project: PROJECT }; // The first reserve is 10 % of the 5-hour window and 2 % of the week.
const refused = (what, hint) => e => { assert.deepEqual([e.exitCode, e.code], [6, 'BUDGET_USED']); assert.match(e.message, what); assert.equal(e.errors[0].hint, hint); return true; };
const again = hours => `It starts again at ${at(hours)}`;
const report = (five, week) => { const r = REPORT(five); r.rate_limits.limits[1].percent = week; return { report: r }; };
const often = t => { const { every } = budget.LIMITS; budget.LIMITS.every = 300; t.after(() => { budget.LIMITS.every = every; }); };

test('T4-08 before a session: just below and just above each limit', async t => {
  await t.test('5-hour window, 90 %', async t => {
    device(t);
    await budget.look(AGENT, reading(80, 10), BUILD);
    await assert.rejects(budget.look(AGENT, reading(80.1, 10), BUILD), refused(/five-hour window: 80\.1 % used, 10 % reserved, limit 90 %/, again(5)));
  });
  await t.test('weekly window, 95 %', async t => {
    device(t);
    await budget.look(AGENT, reading(10, 93), BUILD);
    await assert.rejects(budget.look(AGENT, reading(10, 93.1), BUILD), refused(/weekly window: 93\.1 % used, 2 % reserved, limit 95 %/, again(100)));
  });
  await t.test('what stays free for the owner lowers the weekly limit, and never raises it', async t => {
    const d = device(t, { weeklySharePercent: 100, ownerSharePercent: 30 });
    await budget.look(AGENT, reading(10, 68), ALONE);
    await assert.rejects(budget.look(AGENT, reading(10, 68.1), ALONE), refused(/30 % of it stay free for you: 68\.1 % used, 2 % reserved, limit 70 %/, again(100)));
    d.settings({ weeklySharePercent: 100 });
    await budget.look(AGENT, reading(10, 78), ALONE);
    await assert.rejects(budget.look(AGENT, reading(10, 78.1), ALONE), refused(/20 % of it stay free for you: 78\.1 % used, 2 % reserved, limit 80 %/, again(100)));
    d.settings({ weeklySharePercent: 100, ownerSharePercent: 0 });
    await budget.look(AGENT, reading(10, 93), ALONE);
    await assert.rejects(budget.look(AGENT, reading(10, 93.1), ALONE), refused(/limit 95 %/, again(100)));
  });
  await t.test('the share: only what wz used counts, and the week begins it anew', async t => {
    const d = device(t, { weeklySharePercent: 10, ownerSharePercent: 0 });
    const held = await budget.reserve(AGENT, reading(0, 40), ALONE);
    await budget.settle(AGENT, held, reading(1, 48, 1));
    assert.equal(d.spent(), 8);
    // The last session used 8 %, so 6 % are reserved for the next one: the upper end.
    await assert.rejects(budget.look(AGENT, reading(1, 48, 2), ALONE), refused(/share of Wizzed in this week: 8 % used, 6 % reserved, limit 10 %/, again(100)));
    d.settings({ weeklySharePercent: 14, ownerSharePercent: 0 });
    await budget.look(AGENT, reading(1, 48, 2), ALONE);
    d.settings({ weeklySharePercent: 10, ownerSharePercent: 0 });
    await budget.look(AGENT, reading([1, 106], [3, 268], 101), ALONE);
  });
  await t.test('a session that the owner starts may use the rest, up to the fixed limits, and what it uses counts for the others', async t => {
    const d = device(t, { weeklySharePercent: 10, ownerSharePercent: 20 });
    await budget.settle(AGENT, await budget.reserve(AGENT, reading(0, 81), BUILD), reading(1, 92, 1));
    assert.equal(d.spent(), 11);
    await assert.rejects(budget.look(AGENT, reading(1, 60, 2), ALONE), refused(/share of Wizzed in this week: 11 % used/, again(100)));
    await assert.rejects(budget.look(AGENT, reading(1, 92, 2), BUILD), refused(/weekly window: 92 % used, 6 % reserved, limit 95 %/, again(100)));
  });
  await t.test('of several limits the one that holds longest is named first, because only then the work can go on', async t => {
    device(t);
    await assert.rejects(budget.look(AGENT, reading(99, 99), BUILD), refused(/weekly window.*five-hour window/, again(100)));
  });
});

test('T4-08 without a budget nothing runs unattended, and a share of 0 lets nothing run', async t => {
  const d = device(t);
  await assert.rejects(budget.reserve(AGENT, reading(0, 0), ALONE), { exitCode: 3, code: 'NO_BUDGET' });
  await budget.look(AGENT, reading(0, 0), BUILD);
  d.settings({ weeklySharePercent: 0 });
  await assert.rejects(budget.reserve(AGENT, reading(0, 0), ALONE), { exitCode: 6, code: 'BUDGET_USED' });
});

test('T4-08 a session that runs is ended at the limit, not just below it', async t => {
  often(t);
  await t.test('89 % goes on, 90 % ends it', async t => {
    const agent = fakeAgent(t, { usage: [10, 89, 89, 90], session: { hang: true, end: null } }), r = await run(agent.options());
    assert.deepEqual([r.outcome, r.exitCode, r.ended, r.overBudget.limits.map(l => l.part)], ['stopped', 6, 'stopped', ['five']]);
    assert.match(r.reason, /^the budget is used\. five-hour window: 90 % used, limit 90 %$/);
    assert.ok(agent.seen('usage').length >= 5);
  });
  await t.test('the weekly window', async t => {
    const agent = fakeAgent(t, { usage: [report(10, 50), report(10, 94), report(10, 95)], session: { hang: true, end: null } }), r = await run(agent.options());
    assert.match(r.reason, /weekly window: 95 % used, limit 95 %/);
  });
  await t.test('the share, for a session that started by itself', async t => {
    const usage = [report(10, 50), report(10, 53), report(10, 54)], agent = fakeAgent(t, { usage, session: { hang: true, end: null } });
    ledgerOf(agent.home, { weeklySharePercent: 4 }); const wall = fakeIsolation(t, agent);
    const r = await run(agent.options(wall.alone));
    assert.match(r.reason, /share of Wizzed in this week: 4 % used, limit 4 %/);
  });
  await t.test('80 % of the week ends one that started by itself, and not one that the owner started', async t => {
    const usage = [report(10, 70), report(10, 79), report(10, 80)], agent = fakeAgent(t, { usage, session: { hang: true, end: null } });
    ledgerOf(agent.home, { weeklySharePercent: 80 }); const wall = fakeIsolation(t, agent);
    assert.match((await run(agent.options(wall.alone))).reason, /20 % of it stay free for you: 80 % used, limit 80 %/);
    const byHand = fakeAgent(t, { usage: [report(10, 80), report(10, 94), report(10, 95)], session: { hang: true, end: null } });
    ledgerOf(byHand.home, { weeklySharePercent: 80 });
    assert.match((await run(byHand.options())).reason, /^the budget is used\. weekly window: 95 % used, limit 95 %$/);
  });
});

test('T4-08 a usage that stays unreadable ends the session, one failed reading does not', async t => {
  often(t);
  const { blind } = budget.LIMITS; t.after(() => { budget.LIMITS.blind = blind; });
  const agent = fakeAgent(t, { usage: [10, { text: 'no\n' }, 90], session: { hang: true, end: null } });
  assert.match((await run(agent.options())).reason, /^the budget is used/);
  budget.LIMITS.blind = 1;
  agent.be({ usage: { text: 'no\n' }, session: { hang: true, end: null } });
  const before = { ...reading(10, 10), at: new Date().toISOString() };
  assert.match((await run(agent.options({ before }))).reason, /^the usage could not be read for 0 minutes: the program gave no usage report/);
});
