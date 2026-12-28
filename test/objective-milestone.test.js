'use strict';
// Spec 03, sections 5 and 6: the loop up to the end of a milestone. The accept session finds something, that is repaired, and the milestone is offered.
// What happens when the owner returns it: objective-returned.test.js.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P, ID, NAME } = require('./objective-run-project.js');
const { one, file, answer } = require('./milestone-loop.js');
const journal = require('../core/journal.js');

test('objective: a milestone is looked at, repaired and offered', async t => {
  const p = await objectiveRun(t, one({ work: ['one', 'two'].map(file), agent: { accept: [answer('no'), answer('yes')] } }));
  const FIX = `${ID}-m1-fix-1`, branch = `wz/milestone/${ID}-m1`, r = p.ok(await p.loop());
  assert.deepEqual([r.data.state, r.data.integrated, r.data.offered], ['waiting', [P(1), FIX], ['m1']]);
  const offered = p.git('rev-parse', branch);
  assert.deepEqual([offered, p.remoteHead(branch)], [p.head(), offered], 'the branch of the milestone is pushed');
  assert.match(p.agent.seen('session')[1].input, /The numbers are right/);
  assert.equal(p.agent.seen('accept').length, 2);
  const words = p.agent.seen('accept')[0].words, allowed = words[words.indexOf('--tools') + 1].split(',');
  assert.deepEqual(allowed.filter(x => ['Edit', 'Write', 'NotebookEdit'].includes(x)), [], 'the accept session has no tool that writes files');

  // Nothing is left to do, so another run asks nobody.
  p.ok(await p.loop());
  assert.equal(p.agent.seen('accept').length, 2);
  const looks = (await journal.readAll(NAME)).flatMap(j => j.entries).filter(e => e.action === 'milestone');
  assert.deepEqual(looks.map(e => e.result.offered), [false, true]);
});
