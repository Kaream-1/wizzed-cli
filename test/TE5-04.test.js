'use strict';
// E5-04: the budget is reserved before a session and corrected after it. The owner's own use counts too.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { AGENT, PROJECT, reading, device, ledgerOf } = require('./budget-ledger.js');
const { fakeAgent, REPORT } = require('./fake-agent.js');
const { fakeIsolation } = require('./fake-isolation.js');
const budget = require('../core/budget.js');
const { run } = require('../core/session.js');
const journal = require('../core/journal.js');

const BUILD = { step: 'build', model: 'm' }, ALONE = { ...BUILD, unattended: true, project: PROJECT }, zero = reading(0, 0);
const report = (five, week) => { const r = REPORT(five); r.rate_limits.limits[1].percent = week; return { report: r }; };

test('TE5-04 what is reserved is not free for another session, and after the end only what was used counts', async t => {
  const d = device(t, { weeklySharePercent: 5 });
  const one = await budget.reserve(AGENT, zero, ALONE), two = await budget.reserve(AGENT, zero, ALONE);
  assert.deepEqual([one.reserve, d.ledger().holds.length, d.spent()], [{ five: 10, week: 2 }, 2, 0]);
  await assert.rejects(budget.reserve(AGENT, zero, ALONE), /share of Wizzed in this week: 0 % used, 6 % reserved, limit 5 %/);
  assert.deepEqual(await budget.settle(AGENT, one, reading(1, 0, 1)), { reserved: { five: 10, week: 2 }, used: { five: 0.5, week: 0 } });
  await budget.settle(AGENT, two, reading(1, 1, 2));
  assert.deepEqual([d.ledger().holds, d.spent()], [[], 1]);
  await budget.reserve(AGENT, reading(1, 1, 2), ALONE);
});

test('TE5-04 twenty at the same time never reserve more than there is', async t => {
  const d = device(t, { weeklySharePercent: 9 }), all = await Promise.allSettled(Array.from({ length: 20 }, () => budget.reserve(AGENT, zero, ALONE)));
  assert.deepEqual([all.filter(r => r.status === 'fulfilled').length, d.ledger().holds.length], [4, 4]);
  assert.deepEqual(all.filter(r => r.status === 'rejected').map(r => r.reason.code ?? String(r.reason)), Array(16).fill('BUDGET_USED'));
});

test('TE5-04 the reserve follows the last sessions of the same step and model, within an upper end', async t => {
  const d = device(t), next = async (about = BUILD) => { const held = await budget.reserve(AGENT, zero, about); await budget.settle(AGENT, held, zero); return held.reserve; };
  assert.deepEqual(await next(), { five: 10, week: 2 });
  assert.deepEqual(await next(), { five: 1, week: 1 }, 'one that used nothing still needs a little');
  d.change(l => { l.past = [{ ...BUILD, five: 14, week: 3 }, { ...BUILD, five: 4, week: 1 }]; });
  assert.deepEqual([await next(), await next({ step: 'review', model: 'm' }), await next({ step: 'build', model: 'n' })], [{ five: 14, week: 3 }, { five: 10, week: 2 }, { five: 10, week: 2 }]);
  d.change(l => { l.past = [{ ...BUILD, five: 80, week: 40 }]; });
  assert.deepEqual(await next(), { five: 30, week: 6 });
  for (let i = 0; i < 9; i++) await next();
  assert.deepEqual([await next(), d.ledger().past.filter(p => p.model === 'm' && p.step === 'build').length], [{ five: 1, week: 1 }, 10]);
});

test('TE5-04 usage raised from outside during a session counts for it, in the ledger, the result and the journal', async t => {
  const agent = fakeAgent(t, { usage: [report(10, 20), report(25, 24)] }), d = ledgerOf(agent.home, { weeklySharePercent: 10 }), wall = fakeIsolation(t, agent), alone = agent.options(wall.alone), r = await run(alone);
  const share = { reserved: { five: 10, week: 2 }, used: { five: 15, week: 4 } };
  assert.deepEqual([r.outcome, r.budget, d.spent(), d.ledger().holds], ['finished', share, 4, []]);
  assert.deepEqual((await journal.readAll('example-tool'))[0].entries[1].result.budget, share);
  // 4 % used and 4 % reserved for the next one fit into 10 %. After it nothing more fits.
  agent.be({ usage: [report(25, 24)] });
  assert.equal((await run(alone)).outcome, 'finished');
  d.settings({ weeklySharePercent: 7 });
  await assert.rejects(run(alone), { code: 'BUDGET_USED', exitCode: 6 });
  assert.equal(agent.seen('session').length, 2);
});

test('TE5-04 what is not known is never zero: without a reading at the end the whole reserve counts', async t => {
  const agent = fakeAgent(t, { usage: [10, { text: 'no\n' }] }), d = ledgerOf(agent.home, { weeklySharePercent: 10 }), r = await run(agent.options());
  assert.deepEqual([r.outcome, r.budget, d.spent(), d.ledger().past], ['finished', { reserved: { five: 10, week: 2 }, used: null }, 2, []]);
});

test('TE5-04 a wz that was ended by force gives its reserve back, and at most the reserve counts for the time nobody saw', async t => {
  const d = device(t, { weeklySharePercent: 10 }), dead = spawnSync(process.execPath, ['-e', '']).pid;
  await budget.reserve(AGENT, zero, BUILD);
  d.change(l => { l.holds[0].process = dead; });
  const held = await budget.reserve(AGENT, reading(3, 40, 20), BUILD);
  assert.deepEqual([d.spent(), d.ledger().holds.map(h => h.id)], [2, [held.id]]);
});

test('TE5-04 a session that could not start leaves no reserve behind', async t => {
  const agent = fakeAgent(t, { usage: 10 }), d = ledgerOf(agent.home);
  await assert.rejects(run(agent.options({ beside: () => { throw new Error('planted'); } })), /planted/);
  assert.deepEqual([d.ledger().holds, d.spent()], [[], 0]);
});

test('TE5-04 a damaged ledger and a missing window stop the start', async t => {
  const d = device(t);
  await budget.reserve(AGENT, zero, BUILD);
  for (const text of ['{ "schemaVersion": 1, "wee', '{}', '{ "schemaVersion": 1, "weeks": [{}], "holds": [], "past": [] }']) {
    fs.writeFileSync(d.file, text);
    await assert.rejects(budget.reserve(AGENT, zero, BUILD), { exitCode: 4, code: 'BUDGET_UNREADABLE' });
    assert.equal(fs.readFileSync(d.file, 'utf8'), text);
  }
  fs.renameSync(d.file, path.join(path.dirname(d.file), 'old'));
  await assert.rejects(budget.reserve(AGENT, { ...zero, windows: zero.windows.slice(0, 1) }, BUILD), { exitCode: 4, code: 'USAGE_UNREADABLE' });
});
