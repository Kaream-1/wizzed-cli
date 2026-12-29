'use strict';
// R3-51: each open decision names what waits for it. Code orders the decisions by the number of requirements that wait, directly or through packages.
const test = require('node:test'), assert = require('assert');
const { check, waitingFor } = require('../core/product-plan-check.js');
const { stateProject } = require('./state-project.js');
const { build, model, texts } = require('./plan-project.js');

// Fourteen requirements with one package each. O1 holds up one of them, O2 four and O3 nine, most of them only through other packages.
const NEEDS = { 1: 'O1', 2: 'O2', 3: '02', 4: '03', 5: '02', 6: '–', 7: '06', 8: '07', 9: '07', 10: '06', 11: '10', 12: '10', 13: '12', 14: '09' }, two = n => String(n).padStart(2, '0');
const three = m => {
  const step = n => /^\d/.test(NEEDS[n]) ? step(+NEEDS[n]) + 1 : 1, all = Object.keys(NEEDS).map(Number);
  delete m.phases[2];
  Object.assign(m.phases[1], { items: [['S1-1', 'Everything']], requirements: all.map(n => [`R1-${two(n)}`, 'S1-1', n === 6 ? 'This one waits for the decision O3' : `Part ${n} exists`, 'stated', 'Look']),
    packages: all.sort((a, b) => step(a) - step(b) || a - b).map(n => [`WP1.${two(n)}`, step(n), NEEDS[n] === '–' ? '– (it needs nothing)' : NEEDS[n], 'S', 'Build it', `R1-${two(n)}`]) });
  m.decisions = [['O1', 'Which colour?', 'Recommended: blue', 'WP1.01'], ['O2', 'Which store?', 'Recommended: one file', 'WP1.02'], ['O3', 'Which name?', 'Recommended: Notes', 'R1-06'], ['O4', 'Which form?', 'Decided on 1 December 2026: round', '–']];
};

test('T3-51 the decision that holds up the most comes first, also if most wait only indirectly', async () => {
  const { plan } = await build(three, f => { for (const k in f) f[k] = f[k].replace(/phase 2 shares them/, 'that is all'); }), list = waitingFor(plan);
  assert.deepEqual(check(plan).errors, []);
  assert.deepEqual(list.map(d => [d.id, d.requirements.length]), [['O3', 9], ['O2', 4], ['O1', 1]]);
  assert.deepEqual(list[1].requirements.toSorted(), ['R1-02', 'R1-03', 'R1-04', 'R1-05']);
  assert.deepEqual(list[0].requirements.toSorted(), [6, 7, 8, 9, 10, 11, 12, 13, 14].map(n => `R1-${two(n)}`));
});

test('T3-51 a whole phase can wait', async () => {
  const { plan } = await build(m => { m.decisions.push(['O2', 'Share at all?', 'Recommended: yes', 'Phase 2']); });
  assert.deepEqual(waitingFor(plan).map(d => [d.id, d.requirements.toSorted()]), [['O2', ['R2-01', 'R2-02']], ['O1', ['R2-02']]]);
});

const bare = plan => check(plan).errors.map(e => e.message.replace(/^\S+\.md(?::\d+)?: /, '')).sort();
for (const [name, change, expected] of [
  ['a decision that names nothing', m => m.decisions.push(['O2', 'What colour?', 'Any', '–']), ['O2 is open and names nothing that waits for it']],
  ['a requirement that waits for a decision nobody listed', m => { m.phases[1].requirements[1][2] = 'A damaged file is named; it waits for O5'; }, ['O5 is named, and does not exist', 'R1-02 waits for O5, and no decision of this name is listed']],
  ['a requirement that waits, which the decision does not name', m => { m.decisions[0][3] = 'WP2.02'; }, ['R2-02 waits for O1, but the decision does not name R2-02']],
  ['a requirement that a decision names and that does not say so', m => { m.decisions[0][3] = 'R2-01, R2-02, WP2.02'; }, ['O1 names R2-01, but the row of R2-01 does not say that it waits for O1']],
  ['a package that waits, which the decision does not name', m => { m.decisions[0][3] = 'R2-02'; }, ['WP2.02 waits for O1, but the decision does not name WP2.02']],
]) test(`T3-51 ${name}`, async () => assert.deepEqual(bare((await build(change)).plan), expected));

test('T3-51 one sentence can name several decisions, each with a word about it', async () => {
  const two = said => build(m => { m.decisions.push(['O2', 'Which price?', 'None', 'R2-02']); m.phases[2].requirements[1][2] = said; });
  for (const said of ['It waits for O1 (who may) and O2 (the price)', 'It waits for O1, O2', 'It waits for the decisions O1 and O2']) assert.deepEqual(bare((await two(said)).plan), [], said);
  assert.deepEqual(bare((await two('It waits for O1 (not for O2)')).plan), ['O2 names R2-02, but the row of R2-02 does not say that it waits for O2']);
});

test('T3-51 one that says it only in words gets a warning', async () => {
  const { plan } = await build(m => m.decisions.push(['O2', 'What colour?', 'Any', 'The first window']));
  assert.deepEqual([check(plan).errors, check(plan).warnings.map(w => w.code)], [[], ['DECISION_VAGUE']]);
});

test('T3-51 the command shows them in this order, each with what it holds up', async t => {
  const p = await stateProject(t), m = model(); three(m);
  p.commit(texts(m));
  const r = p.ok(await p.wz(null, 'plan', '--status')), at = id => r.text.indexOf(`  ${id}: `);
  assert.ok(at('O3') > 0 && at('O3') < at('O2') && at('O2') < at('O1') && at('O4') < 0, r.text);
  assert.match(r.text, /O2: Which store\? Recommended: one file\. It holds up 4 requirements: R1-02, R1-03/);
  assert.deepEqual([r.data.start, r.data.held.map(w => [w.package, w.conditions])], [['WP1.06'], [['WP1.02', ['O2']], ['WP1.01', ['O1']]]]);
  assert.deepEqual(r.data.waiting.find(w => w.package === 'WP1.04'), { package: 'WP1.04', needs: ['WP1.03'], conditions: [] });
});
