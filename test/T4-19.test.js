'use strict';
// R4-19: a reading is a value, or "unavailable" with a reason. It is never zero for "not known".
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent, REPORT } = require('./fake-agent.js');
const { read } = require('../core/usage.js');
const { controller } = require('../core/process-tree.js');
const adapters = require('../core/adapters.js');
const schemaCheck = require('../core/schema-check.js');

const limits = (...list) => ({ report: { rate_limits: { limits: list } } }), row = more => ({ kind: 'session', percent: 5, resets_at: '2099-01-01T00:00:00Z', ...more });
const CASES = {
  'no sign-in, so no report': [{ text: 'Not signed in\n' }, /no usage report/],
  'nothing at all': [{ text: '' }, /no usage report/],
  'half a line': [{ text: '{"usage_report":{"rate_' }, /no usage report/],
  'a report without limits': [{ report: { rate_limits: null } }, /could not get the limits/],
  'an empty list of limits': [limits(), /names no window/],
  'a value of an earlier time': [{ report: REPORT(5), content: 'Showing last-known usage' }, /old reading/],
  'no number': [limits(row({ percent: null })), /another form than expected.*usedPercent/],
  'a number as text': [limits(row({ percent: '5' })), /another form/],
  'a window that has ended': [limits(row({ resets_at: '2020-01-01T00:00:00Z' })), /older than its last reset/],
  'a time that is none': [limits(row({ resets_at: 'tomorrow' })), /another form/],
  'the program fails': [{ report: REPORT(5), exit: 1 }, /exit code 1/],
};

test('T4-19 whatever is missing: "unavailable" with a reason, and no number', async t => {
  const agent = fakeAgent(t), adapter = adapters.list()[0], control = await controller();
  t.after(() => control.close());
  for (const [name, [usage, reason]] of Object.entries(CASES)) await t.test(name, async () => {
    agent.be({ usage });
    const r = await read(adapter, { control });
    assert.deepEqual([r.status, r.windows, r.session], ['unavailable', [], null]);
    assert.match(r.reason, reason);
    assert.deepEqual(schemaCheck.check(schemaCheck.load('usage'), r), []);
  });
  await t.test('nothing of a question stays on the disk', () => assert.deepEqual(fs.readdirSync(path.join(agent.home, '.wizzed', 'state', 'agents', adapter.id)), []));
});

test('T4-19 the program is gone, or does not answer', async t => {
  const agent = fakeAgent(t, { usage: { hang: true } }), adapter = adapters.list()[0], began = Date.now();
  const r = await read(adapter, { limit: 3000 });
  assert.deepEqual([r.status, r.reason], ['unavailable', 'the program gave no answer in 3 seconds']);
  assert.ok(Date.now() - began < 30_000);
  const [{ process: id }] = agent.seen();
  const alive = () => { try { process.kill(id, 0); return true; } catch { return false; } };
  for (const end = Date.now() + 2000; alive() && Date.now() < end;) await new Promise(r => setTimeout(r, 20)); // The system still lists a program for a moment after its end.
  assert.ok(!alive(), 'the program still runs');

  for (const f of fs.readdirSync(agent.folder)) if (f.startsWith(adapter.manifest.program[0])) fs.rmSync(path.join(agent.folder, f));
  const gone = await read(adapter, { env: { ...process.env, PATH: agent.folder, ...(process.env.Path && { Path: agent.folder }) } });
  assert.deepEqual([gone.status, gone.windows], ['unavailable', []]);
  assert.match(gone.reason, /was not found/);
});

test('T4-19 a real zero is a value', async t => {
  fakeAgent(t, { usage: 0 });
  const r = await read(adapters.list()[0]);
  assert.deepEqual([r.status, r.reason, r.windows[0].usedPercent], ['ok', null, 0]);
});
