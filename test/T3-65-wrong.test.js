'use strict';
// R3-65: an assumption proves wrong, and three packages depend on it. They are named, one package changes what rested on it, and the next commission asks.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P, ID } = require('./objective-run-project.js');
const { one, file, answer } = require('./milestone-loop.js');
const { packs, register, said, uses } = require('./assumption-loop.js');

const FIX = `${ID}-m1-fix-1`, price = n => `src/export/price${n}.js`;

test('R3-65 one proves wrong with three packages that depend on it', async t => {
  const block = said('as-currency', { 'Assumption (as-currency)': 'Prices are in euro', 'Needed by': [1, 2, 3].map(P).join(', ') });
  const work = [1, 2, 3].map(n => ({ files: { [price(n)]: uses('as-currency') }, message: n === 1 ? `Work\n\n${block}` : 'Work' }));
  const p = await objectiveRun(t, one({ list: packs(4), work: [...work, { ...file('four'), message: 'Work\n\nWrong assumption (as-currency): Prices are in dollars, the contract with the shop says so' }, { files: Object.fromEntries([1, 2, 3].map(n => [price(n), 'dollars\n'])) }], agent: { accept: [answer('yes')] } }));
  const r = p.ok(await p.loop());
  assert.deepEqual([[...r.data.integrated].sort(), r.data.offered], [[FIX, ...[1, 2, 3, 4].map(P)].sort(), ['m1']], r.text);
  const packet = p.agent.seen('session')[4].input;
  for (const n of [1, 2, 3]) assert.ok(packet.includes(P(n)));
  assert.match(packet, /Prices are in dollars/);
  const a = register(p)['as-currency'];
  assert.deepEqual([a.status, a.dependsOnIt], ['wrong', [1, 2, 3].map(P)]);

  const page = p.ok(await p.wz(null, 'objective', '--page', ID));
  assert.match(page.text, /as-currency \(wrong\): Prices are in euro/);
  assert.match(page.data.warnings.map(w => w.text).join(), /as-currency was assumed and is wrong.*obj-1-p1, obj-1-p2, obj-1-p3/);
  const shown = p.ok(await p.wz(null, 'objective', '--assumptions', ID)).data.objectives[0];
  assert.deepEqual(shown.forNextCommission.map(q => [q.id, q.dependsOnIt]), [['as-currency', [1, 2, 3].map(P)]]);
});

test('R3-65 what is not recorded as it has to be goes back to a session, and is stored only then', async t => {
  const without = said('as-tax', { 'How to change': null }), files = { [price(1)]: uses('as-tax') };
  const p = await objectiveRun(t, one({ list: packs(1), work: [{ files, message: `Work\n\n${without}` }, { files: { [price(1)]: `${uses('as-tax')}again\n` }, message: `Again\n\n${said('as-tax')}` }], agent: { accept: [answer('yes')] } }));
  const r = p.ok(await p.loop());
  assert.deepEqual([r.data.offered, p.agent.seen('session').length], [['m1'], 2], r.text);
  assert.match(p.agent.seen('session')[1].input, /How to change:" is missing/);
  assert.equal(register(p)['as-tax'].howToChange, 'the line in as-tax.js');
});
