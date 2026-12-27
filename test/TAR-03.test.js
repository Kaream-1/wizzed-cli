'use strict';
// AR-03: if two sources disagree, this order counts: running code and checks → approved decision → specification → finding → handoff note.
const { test } = require('node:test'), assert = require('assert');
const { runProject } = require('./run-project.js');

test('TAR-03 a handoff note says "finished" and a check says "failed": the check counts, and the contradiction is reported', async t => {
  const p = await runProject(t, { work: [{ files: { 'p-1/a.txt': 'better\n' } }] });
  const { sha } = await p.work('p-1', { names: null, release: false, merge: false });
  await p.prove('p-1', ['unit'], 'failed'); p.ok(await p.wz('s-p-1', 'claim', 'p-1', '--release')); p.git('checkout', '-q', 'main');
  p.handoff('p-1', '# Handoff\n\nEverything works.\n\nState: finished\n');

  const no = await p.run();
  assert.deepEqual([no.exitCode, no.errors[0].code, p.agent.seen().length], [3, 'DIFFERENCE', 0]);
  assert.match(no.errors[0].message, /said to be finished, but unit failed/);
  p.ok(await p.wz(null, 'state', '--answer', no.data.differences[0].key, 'repair'));

  const { text, entries } = p.ok(await p.run('p-1', '--dry')).data.packet;
  assert.match(text, /## Open criteria\n- a1: works .*\[open; /);
  assert.match(text, /## Contradictions\n- p-1 is said to be finished, but unit failed at [0-9a-f]{12} \(answer: repair\) \[contradicted; handoff .*evidence/);
  assert.match(text, new RegExp(`## Last failure\\n- In a clean copy failed: unit .*\\[verified; evidence; ${sha.slice(0, 12)}\\]`));
  assert.ok(!text.includes('Everything works') && !text.includes('Finished criteria'), 'the note itself is not handed on');
  assert.deepEqual([...new Set(entries.map(e => e.section))].slice(0, 4), ['Goal', 'Open criteria', 'Contradictions', 'Last failure']);
  assert.match(text, /this order counts: running code and checks, approved decision, specification, finding, note/);

  const done = p.ok(await p.run()).data;
  assert.equal(done.state, 'finished');
  assert.ok(!p.handoffOf().includes('Everything works') && /^State: finished$/m.test(p.handoffOf()), 'wz writes its own, from the evidence');
});
