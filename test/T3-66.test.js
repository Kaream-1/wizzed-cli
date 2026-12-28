'use strict';
// R3-66: one answer is missing, and three packages do not need it. All three are built, the fourth follows with the answer, and only then the milestone is offered.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P } = require('./objective-run-project.js');
const { one, file, answer } = require('./milestone-loop.js');
const { packs, register } = require('./assumption-loop.js');

const missing = { id: 'as-currency', text: 'Prices are in euro', status: 'open', changesOutcome: true, reason: 'the brief names no currency', ifWrong: 'every price is wrong', howToChange: 'the line in one.txt', canUndo: false, dependsOnIt: [P(1)], source: 'usual choice' };

test('R3-66 one answer is missing: three packages are built without it, the fourth waits for it alone', async t => {
  const p = await objectiveRun(t, one({ list: packs(4), agreed: c => { c.assumptions = [missing]; }, work: ['two', 'three', 'four', 'one'].map(file), agent: { accept: [answer('yes')] } }));
  let r = await p.loop();
  assert.deepEqual([[...r.data.integrated].sort(), r.data.offered], [[P(2), P(3), P(4)], []], r.text);
  const { open: [card, ...more] } = await p.cards();
  assert.deepEqual([more, card.about, card.reason, card.blocks, r.data.cards], [[], 'assumption', 'requirement', [P(1)], [card.id]]);
  assert.match(card.question, /Prices are in euro/);
  assert.match((await p.see()).packages.find(x => x.package === P(1)).why.join(), /needs your answer about as-currency/);

  // Asked once: the next run starts no session and writes no second card.
  r = await p.loop();
  assert.deepEqual([r.data.cards, (await p.cards()).open.length, p.agent.seen('session').length, p.agent.seen('accept').length], [[], 1, 3, 0]);

  await p.answer(card.id, 'answer', 'Prices are in Swiss francs');
  r = p.ok(await p.loop());
  assert.deepEqual([r.data.integrated, r.data.offered], [[P(1)], ['m1']]);
  assert.match(p.agent.seen('session')[3].input, /as-currency.*Prices are in Swiss francs/);
  assert.deepEqual([register(p)['as-currency'].status, register(p)['as-currency'].why], ['confirmed', 'Prices are in Swiss francs']);
});
