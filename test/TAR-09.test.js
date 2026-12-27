'use strict';
// AR-09: wz and the owner's usage guard read the same reading. wz has no count of its own that could differ.
const test = require('node:test'), assert = require('assert');
const { fakeAgent, REPORT } = require('./fake-agent.js');
const { run } = require('../core/session.js');

// The guard asks the maker of the agent too. That both show the same value with the real program was measured: docs/adr/0014-adapter.md.
test('TAR-09 the value is that of the maker, whatever the session used', async t => {
  const agent = fakeAgent(t, { usage: [56, 56], session: { end: { modelUsage: { large: { inputTokens: 9e9, outputTokens: 9e9, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } } } } });
  const r = await run(agent.options()), told = REPORT(56).rate_limits.limits.map(l => [l.percent, l.resets_at]);
  for (const u of [r.usage.before, r.usage.after]) assert.deepEqual(u.windows.map(w => [w.usedPercent, w.resetsAt]), told);
  assert.deepEqual(agent.seen('usage').map(s => s.input), ['/usage', '/usage']);
});
