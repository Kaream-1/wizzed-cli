'use strict';
// AR-11: an agent may use its own subagents and scripts inside a step. It still ends as one step with one result.
const test = require('node:test'), assert = require('assert');
const { fakeAgent } = require('./fake-agent.js');
const { run } = require('../core/session.js');
const journal = require('../core/journal.js');

test('TAR-11 a session with subagents is one step with one result', async t => {
  const sub = n => [{ type: 'assistant', parent_tool_use_id: `t${n}`, message: { content: 'part' } }, { type: 'user', parent_tool_use_id: `t${n}`, message: { content: 'result of a part' } }];
  const usage = (i, o) => ({ inputTokens: i, outputTokens: o, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 });
  const agent = fakeAgent(t, { session: { events: [1, 2, 3].flatMap(sub), end: { subagent_stats: { spawned: 3 }, modelUsage: { large: usage(10, 1), small: usage(300, 30) } } } });
  const r = await run(agent.options({ step: 'review', kind: null, rights: 'read' }));
  assert.deepEqual([r.outcome, r.subagents, r.answer], ['finished', 3, 'done']);
  assert.deepEqual(r.usage.after.session.tokens, { input: 310, output: 31, cacheRead: 0, cacheWrite: 0 }, 'what they used belongs to the step');
  const files = await journal.readAll('example-tool');
  assert.deepEqual(files.flatMap(f => f.entries.map(e => [e.action, e.phase])), [['session-start', 'intent'], ['session-start', 'result']]);
  assert.equal(agent.seen('session').length, 1);
});
