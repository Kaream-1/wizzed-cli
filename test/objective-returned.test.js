'use strict';
// Spec 03, sections 5 and 6: the owner returns a milestone, the loop repairs what they named, offers it again on a new branch, and they accept it.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P, ID } = require('./objective-run-project.js');
const { one, file, answer } = require('./milestone-loop.js');

test('objective: a returned milestone is repaired, offered again and accepted', async t => {
  const p = await objectiveRun(t, one({ work: ['one', 'two'].map(file), agent: { accept: [answer('yes')] } }));
  const FIX = `${ID}-m1-fix-1`, decide = (...words) => p.wz(null, 'objective', '--decide', ID, ...words), first = `wz/milestone/${ID}-m1`;
  let r = p.ok(await p.loop());
  assert.deepEqual([r.data.state, r.data.integrated], ['waiting', [P(1)]]);
  const offered = p.git('rev-parse', first);
  p.ok(await decide('return', '--reason', 'incomplete: the date is missing'));
  r = p.ok(await p.loop());
  assert.deepEqual([r.data.state, r.data.integrated], ['waiting', [FIX]]);
  assert.match(p.agent.seen('session')[1].input, /the date is missing/);
  assert.deepEqual([p.git('rev-parse', first), p.git('rev-parse', `${first}-2`)], [offered, p.head()], 'the first branch never moves');
  // wz added a package to the plan, whose file is protected in every project. So the name of a qualified person has to stand there.
  assert.match(p.ok(await p.wz(null, 'objective', '--page', ID)).text, /None in a package\. But the plan of obj-1 changed/);
  p.ok(await decide('accept', '--reviewer', 'Ada'));
  r = p.ok(await p.loop());
  assert.equal(r.data.state, 'accepted');
  assert.match(r.text, /You accepted every milestone/);
});
