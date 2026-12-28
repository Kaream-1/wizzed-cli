'use strict';
// AR-07: the report counts how often it was planned again, and how many of these led to an accepted milestone.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { objectiveRun, P, ID, NAME, BRANCH } = require('./objective-run-project.js');
const { json } = require('./objective-project.js');

test('AR-07 the status counts the corrections, and those that led to an accepted milestone', async t => {
  const p = await objectiveRun(t, { agreed: c => { c.mandate.maxReplans = 5; } });
  await p.start();
  const count = async () => { const r = await p.wzObjective([], { status: true }); return [r.data.objectives[0].replans, r.text]; };
  assert.deepEqual((await count())[0], { tried: 0, limit: 5, made: 0, accepted: 0 });
  assert.equal((await p.corrects(P(1), {}, p.proposal(list => { list[0].goal = 'other'; }))).state, 'planned');
  assert.equal((await p.corrects(P(2), {}, p.proposal(() => {}))).state, 'card');
  assert.deepEqual((await count())[0], { tried: 2, limit: 5, made: 1, accepted: 0 }, 'a session without a plan that holds counts as tried');

  p.git('merge', '-q', '--no-ff', '-m', 'The milestone', BRANCH); p.git('push', '-q', 'origin', 'main');
  fs.writeFileSync(path.join(p.at('records', 'decisions', NAME), '2.json'), json({ schemaVersion: 1, type: 'milestone', project: NAME, package: null, commit: p.git('rev-parse', 'main'), class: 'ordinary', decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '', at: new Date().toISOString(), secondsOnPage: 40, details: { objective: ID, milestone: 'm1' } }));
  const [now, text] = await count();
  assert.equal(now.accepted, 1);
  assert.match(text, /planned again: 2 of 5; changed the plan: 1, of these in an accepted milestone: 1/);
});
