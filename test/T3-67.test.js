'use strict';
// R3-67: what has none of the six reasons is decided by the session, recorded, shown on the page with its way back, and undone in that way.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P, ID } = require('./objective-run-project.js');
const { one, answer } = require('./milestone-loop.js');
const { packs, register, said, uses } = require('./assumption-loop.js');

const DB = 'src/export/db.js', FIX = `${ID}-m1-fix-1`;
const asks = n => ({ files: { [`src/export/q${n}.txt`]: `${n}\n` }, message: 'Work\n\nNeeds the owner (money: a faster database): Which database?' });

test('R3-67 a technical choice with the reason "money" but no cost is decided alone, shown with its way back, and undone in that way', async t => {
  const decided = { files: { [DB]: `${uses('as-db')}module.exports = 'small';\n` }, message: `Work\n\n${said('as-db', { 'Assumption (as-db)': 'The small database is enough', 'How to change': `the last line of ${DB}` })}` };
  const p = await objectiveRun(t, one({ list: packs(1), work: [asks(1), decided, { files: { 'src/export/note.txt': 'the database\n' } }, { files: { [DB]: "module.exports = 'large';\n" } }], agent: { accept: [answer('yes')] } }));
  let r = p.ok(await p.loop());
  assert.deepEqual([r.data.integrated, r.data.offered, r.data.cards, (await p.cards()).open], [[P(1)], ['m1'], [], []], r.text);
  assert.match(p.agent.seen('session')[1].input, /asked the owner, but "money" names no amount/);
  assert.equal(register(p)['as-db'].package, P(1));

  const page = p.ok(await p.wz(null, 'objective', '--page', ID));
  assert.match(page.text, /What was assumed: 1\.[^\n]*\n +as-db: The small database is enough\n +If wrong: a number is wrong\. Way back: the last line of src\/export\/db\.js/);
  assert.ok(page.text.indexOf('What was assumed') < page.text.indexOf('What users can do now'));

  // The way back: the owner says what is right and returns the milestone.
  p.ok(await p.wz(null, 'objective', '--wrong', ID, 'as-db', '--reason', 'Take the large one'));
  p.ok(await p.wz(null, 'objective', '--decide', ID, 'return', '--reason', 'incomplete: the database'));
  r = p.ok(await p.loop());
  assert.ok(r.data.integrated.includes(FIX), r.text);
  assert.match(p.agent.seen('session')[3].input, /The way back that was named: the last line of src\/export\/db\.js/);
  assert.equal(p.show(DB), "module.exports = 'large';");
  assert.deepEqual([register(p)['as-db'].status, register(p)['as-db'].why], ['wrong', 'Take the large one']);
});

test('R3-67 after the third question without a reason the plan is corrected, and the owner is never asked', async t => {
  const p = await objectiveRun(t, one({ list: packs(1), work: [asks(1), asks(2), asks(3), { files: { 'src/export/end.txt': 'end\n' } }], agent: { accept: [answer('yes')] } }));
  p.be({ accept: [answer('yes')], plan: [{ answer: p.proposal(list => { list[0].goal = 'The small database is enough'; }) }] });
  const r = p.ok(await p.loop());
  assert.deepEqual([p.agent.seen('session').length, p.agent.seen('plan').length, r.data.integrated, r.data.cards], [4, 1, [P(1)], []], r.text);
});
