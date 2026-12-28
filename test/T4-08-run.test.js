'use strict';
// R4-08 in a whole run of `wz run`: nothing begins without room, and at a limit the work is saved and the next run goes on.
const test = require('node:test'), assert = require('assert');
const { runProject } = require('./run-project.js');
const budget = require('../core/budget.js');

test('T4-08 wz run without room: no question, no claim, no branch', async t => {
  const p = await runProject(t, { agent: { usage: 85 } }), r = await p.run();
  assert.deepEqual([r.exitCode, r.errors[0].code, p.asked, p.claimed(), p.agent.seen('session').length, p.remoteBranches()], [6, 'BUDGET_USED', [], false, 0, []]);
});

test('T4-08 wz run at a limit: the work is saved, the package is free, and the next run finishes it', async t => {
  const { every } = budget.LIMITS; budget.LIMITS.every = 300; t.after(() => { budget.LIMITS.every = every; });
  const p = await runProject(t, { work: [{ files: { 'p-1/a.txt': 'one\n' }, keep: true, stay: true }], agent: { usage: [10, 10, 10, 90] } }), r = await p.run();
  assert.deepEqual([r.exitCode, r.errors[0].code, r.data.state, r.data.next, p.claimed()], [6, 'BUDGET_USED', 'continue', 'session', false]);
  assert.match(r.errors[0].message, /The session was ended: the budget is used\. five-hour window: 90 % used/);
  assert.match(r.errors[0].hint, /^It starts again at 2099-/);
  assert.match(p.asked[0], /^Limit: {4}five-hour window: 10 % used, 10 % reserved, limit 90 %$/m);
  assert.match(p.handoffOf(), /BUDGET_USED/);
  assert.ok(p.git('for-each-ref', 'refs/wizzed/'), 'a checkpoint is there');

  p.does({ files: { 'p-1/b.txt': 'two\n' } }); p.be({ usage: 10 });
  assert.equal(p.ok(await p.run()).data.state, 'finished');
});
