'use strict';
// E3-09: planning again stops at maxReplans. The card then shows what was tried.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P } = require('./objective-run-project.js');

test('E3-09 a goal that cannot be reached ends at maxReplans with a card, and one yes gives one more try', async t => {
  const work = [1, 2, 3, 4].map(n => ({ files: { 'src/export/one.txt': `${n}\n` }, message: `Work\n\nDeviation: wall number ${n}` }));
  const p = await objectiveRun(t, { list: [{}], work, agreed: c => { c.mandate.maxReplans = 2; } });
  p.be({ plan: [1, 2, 3].map(n => ({ answer: p.proposal(list => { list[0].goal = `way ${n}`; }, { what: `way number ${n}`, why: `wall ${n}` }) })) });
  const r = await p.loop();
  assert.deepEqual([p.agent.seen('plan').length, p.agent.seen('session').length], [2, 3]);
  const [card] = (await p.cards()).open;
  assert.deepEqual([r.data.cards, card.about, card.options.map(o => o.id)], [[card.id], 'replans', ['once-more', 'stop']]);
  assert.match(card.question, /the mandate allows 2/);
  assert.match(card.proof.join('\n'), /wall number 3[\s\S]*Attempt 1, for obj-1-p1: the plan changed: way number 1\n[\s\S]*Attempt 2, for obj-1-p1: the plan changed: way number 2/);

  await p.loop();
  assert.equal(p.agent.seen('plan').length, 2, 'without an answer nothing happens');
  await p.answer(card.id, 'once-more', 'Try it with the old format');
  await p.loop();
  assert.deepEqual([p.agent.seen('plan').length, p.agent.seen('session').length], [3, 4]);
  assert.match(p.agent.seen('plan')[2].input, /Try it with the old format/);
  const open = (await p.cards()).open;
  assert.equal(open.length, 1);
  assert.match(open[0].question, /tried 3 times, and the mandate allows 3/);
});
