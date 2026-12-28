'use strict';
// R3-66: a stand-in holds the place of an answer. The work goes on, nothing is offered as finished before the answer, and no way leads a stand-in to a release.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P, ID } = require('./objective-run-project.js');
const { milestoneProject } = require('./milestone-project.js');
const { one, file, answer } = require('./milestone-loop.js');
const { packs, register, said, stand } = require('./assumption-loop.js');
const assumptions = require('../core/assumptions.js');

const MAIL = 'src/export/mail.js', FIX = `${ID}-m1-fix-1`;
const block = said('as-mail', { 'Can be undone': 'no', 'Stand-in (account: the mail service)': 'Which account sends the mail?' });

test('R3-66 a stand-in holds the milestone back until the owner answered and a package put the answer in', async t => {
  const p = await objectiveRun(t, one({ list: packs(2), work: [{ files: { [MAIL]: stand('as-mail') }, message: `Work\n\n${block}` }, file('two'), { files: { [MAIL]: '// office@example.invalid\n' } }], agent: { accept: [answer('yes')] } }));
  let r = await p.loop();
  assert.deepEqual([r.data.integrated, r.data.offered, p.agent.seen('accept').length], [[P(1), P(2)], [], 0], r.text);
  const { open: [card, ...more] } = await p.cards();
  assert.deepEqual([more, card.reason, card.fact, card.question], [[], 'account', 'the mail service', 'Which account sends the mail?']);
  assert.match((await p.see()).objectives[0].why.join(), /stand-in as-mail waits for your answer/);

  await p.answer(card.id, 'answer', 'office@example.invalid');
  r = p.ok(await p.loop());
  assert.deepEqual([r.data.integrated, r.data.offered], [[FIX], ['m1']]);
  assert.match(p.agent.seen('session')[2].input, /office@example\.invalid/);
  assert.equal(register(p)['as-mail'].status, 'confirmed');
  assert.doesNotMatch(p.show(MAIL), /STAND-IN/);
});

test('R3-66 a stand-in that no register names is refused at the last look, and at the yes of the owner', async t => {
  const p = await milestoneProject(t);
  await p.integrated(1, { [MAIL]: stand('as-old') });
  const r = await p.look();
  assert.deepEqual([r.offered, r.problems.map(x => [x.kind, x.id]), r.package, r.faults], [false, [['stand-in', 'as-old']], FIX, []]);
  assert.ok(p.planNow().milestones[0].packages[0].touches.includes(MAIL));
});

test('R3-66 a milestone that was offered with a stand-in all the same cannot be accepted', async t => {
  const p = await objectiveRun(t, one({ files: { [MAIL]: stand('as-old') }, work: [file('one')], agent: { accept: [answer('yes')] } })), { standIns } = assumptions;
  // As if an older version, which did not look for stand-ins, had offered it.
  assumptions.standIns = async () => [];
  try { assert.deepEqual(p.ok(await p.loop()).data.offered, ['m1']); } finally { assumptions.standIns = standIns; }
  const yes = await p.wz(null, 'objective', '--decide', ID, 'accept', '--reviewer', 'Ada');
  assert.deepEqual([yes.errors[0].code, /as-old in src\/export\/mail\.js/.test(yes.errors[0].message)], ['STAND_IN_LEFT', true]);
});
