'use strict';
// E3-04: a step outside the mandate becomes a decision card, and independent work goes on.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P } = require('./objective-run-project.js');
const { startWz } = require('./helpers.js');

const file = (name, text = `${name}\n`) => ({ files: { [`src/export/${name}.txt`]: text } }), PARTS = 'src/export/package.json';
const adds = { files: { 'src/export/one.txt': 'one\n', [PARTS]: '{ "dependencies": { "a-part": "1.0.0" } }\n' } };
const refused = async (work, code, message = /./) => assert.rejects(work, e => { assert.equal(e.code, code, e.stack); assert.match(e.message, message); return true; });

test('E3-04 a new dependency waits for the owner, the other package goes on, and a yes counts for these files only', async t => {
  const p = await objectiveRun(t, { work: [adds, file('two')] });
  const r = await p.loop();
  assert.deepEqual([r.data.integrated, r.data.stopped.map(s => [s.package, s.code])], [[P(2)], [[P(1), 'NEW_DEPENDENCY']]]);
  const { open: [card, ...more] } = await p.cards();
  assert.deepEqual([more, card.package, card.about, card.reason, card.options.map(o => o.id), card.blocks], [[], P(1), 'dependency', 'outside-mandate', ['allow', 'another-way', 'stop'], [P(1)]]);
  assert.match(card.question, /src\/export\/package\.json/);
  assert.deepEqual(r.data.cards, [card.id]);

  // Asked once: another run changes nothing and starts no session.
  const again = await p.loop();
  assert.deepEqual([again.errors[0].code, again.data.cards, (await p.cards()).open.length, p.agent.seen('session').length], ['NOTHING_OFFERED', [], 1, 2]);
  assert.match(again.text, new RegExp(`${card.id} waits for your answer`));

  // Only the owner answers, at a terminal.
  const session = await startWz(['objective', '--answer', card.id, 'allow', '--json'], { cwd: p.cwd, home: p.home, env: { WZ_SESSION: 's-1', WZ_AGENT: 'any' } });
  assert.notEqual(session.status ?? session.exitCode, 0);
  assert.equal((await p.cards()).open.length, 1, 'a session cannot answer');
  await refused(p.answer(card.id, 'yes'), 'WRONG_USE', /has no option "yes"/);
  await refused(p.answer(card.id, 'another-way'), 'WRONG_USE', /needs your words/);
  await refused(p.answer('card-000000000000', 'allow'), 'NO_CARD');
  await p.answer(card.id, 'allow');
  await refused(p.answer(card.id, 'stop'), 'ANSWERED');

  const last = p.ok(await p.loop());
  assert.deepEqual([last.data.done, last.data.integrated], [2, [P(1)]]);
  assert.equal(p.agent.seen('session').length, 2, 'what was allowed is not built once more');
  assert.match(p.show(PARTS), /a-part/);
  assert.equal((await p.cards()).answered[0].answer.option, 'allow');
});

test('E3-04 "another way" gives the words of the owner to the next session', async t => {
  const p = await objectiveRun(t, { list: [{ acceptance: ['a1', 'a2'].map(id => ({ id, statement: 'works', proof: 'check:unit' })) }], work: [adds, { files: { [PARTS]: null } }] });
  await p.loop();
  await p.answer((await p.cards()).open[0].id, 'another-way', 'Write it without a part from elsewhere');
  assert.equal(p.ok(await p.loop()).data.done, 1);
  assert.match(p.agent.seen('session')[1].input, /Write it without a part from elsewhere/);
  assert.throws(() => p.show(PARTS));
});

test('E3-04 a question of a session becomes a card with its reason, also if wz was ended before the card was written; "stop" leaves it', async t => {
  const p = await objectiveRun(t, { list: [{}], work: [{ ...file('one'), message: 'Work\n\nNeeds the owner (account: the mail service): which account sends the mail?' }] });
  await p.start();
  assert.equal((await p.run(P(1))).errors[0].code, 'NEEDS_OWNER');
  assert.deepEqual((await p.cards()).open, [], 'the run of one package ended before a card was written');
  await p.loop();
  const [card] = (await p.cards()).open;
  assert.deepEqual([card.about, card.reason, card.fact], ['owner', 'account', 'the mail service']);
  assert.match(card.question, /which account sends the mail/);
  await p.answer(card.id, 'stop');
  const r = await p.loop();
  assert.deepEqual([r.errors[0].code, p.agent.seen('session').length], ['NOTHING_OFFERED', 1]);
  assert.match(r.text, /you said to leave it/);
});
