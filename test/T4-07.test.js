'use strict';
// R4-07: the usage is read before and after each session. If it cannot be read, no session starts.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent, REPORT } = require('./fake-agent.js');
const { run } = require('../core/session.js');
const journal = require('../core/journal.js');

test('T4-07 without a reading nothing starts: exit code 4 with the reason', async t => {
  const agent = fakeAgent(t, { usage: { text: 'Please sign in\n' } });
  await assert.rejects(run(agent.options()), e => {
    assert.deepEqual([e.exitCode, e.code], [4, 'USAGE_UNREADABLE']);
    assert.match(e.message, /gave no usage report/);
    assert.equal(e.data.usage.status, 'unavailable');
    return true;
  });
  assert.deepEqual(agent.seen().map(s => s.kind), ['usage']);
  assert.deepEqual(await journal.readAll('example-tool'), []);
  assert.equal(fs.existsSync(path.join(agent.home, '.wizzed', 'state', 'sessions')), false);
});

test('T4-07 the reading before and the one after stand in the result and in the journal', async t => {
  const agent = fakeAgent(t, { usage: [10, 12] }), r = await run(agent.options());
  assert.deepEqual(agent.seen().map(s => s.kind), ['usage', 'session', 'usage']);
  const percent = u => u.windows.map(w => [w.windowKey, w.usedPercent]);
  assert.deepEqual(percent(r.usage.before), [['five-hour', 10], ['weekly', 7], ['weekly_scoped:Large', 0]]);
  assert.deepEqual(percent(r.usage.after)[0], ['five-hour', 12]);
  assert.deepEqual(r.usage.after.session, { tokens: { input: 100, output: 20, cacheRead: 3, cacheWrite: 4 }, usd: null });
  const [{ entries }] = await journal.readAll('example-tool');
  assert.deepEqual(entries.map(e => [e.action, e.phase, e.key, e.exitCode]), [['session-start', 'intent', r.session, null], ['session-start', 'result', r.session, 0]]);
  assert.deepEqual([entries[1].result.usageBefore, entries[1].usage], [r.usage.before, r.usage.after]);
});

test('T4-07 a reading that fails only afterwards is named and does not hide the result', async t => {
  const agent = fakeAgent(t, { usage: [10, { report: REPORT(10), exit: 1 }] }), r = await run(agent.options());
  assert.equal(r.outcome, 'finished');
  assert.deepEqual([r.usage.after.status, r.usage.after.reason, r.usage.after.windows], ['unavailable', 'the program ended with exit code 1', []]);
  assert.equal(r.usage.after.session.tokens.input, 100);
});
