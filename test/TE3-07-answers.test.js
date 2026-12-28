'use strict';
// E3-07: what an answer of the accept session needs, and what counts for an item.
const { test } = require('node:test'), assert = require('assert');
const { milestoneProject } = require('./milestone-project.js');
const accept = require('../core/accept.js');

test('TE3-07 an answer that leaves out an item or gives no proof is asked for again, and twice is the limit', async t => {
  const p = await milestoneProject(t);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  p.say(a => { a.acceptance.pop(); });
  await assert.rejects(p.look(), e => e.code === 'NO_VALID_ANSWER' && /"a2" needs exactly one answer/.test(e.message));
  assert.equal(p.asked.length, 2);
  assert.match(p.asked[1].task, /An earlier answer could not be used:\n- acceptance: the item "a2"/);
  p.say((a, n) => { if (n === 3) a.acceptance[0].how = null; });
  assert.ok((await p.look()).offered);
  assert.equal(p.asked.length, 4);
});

test('TE3-07 what counts for an item', () => {
  const contract = { acceptance: [{ id: 'a', proof: 'check:unit' }] }, value = (met, started = true) => ({ started, acceptance: [{ id: 'a', met, why: 'w', how: 'h' }] });
  const judge = (met, unit, hidden = [], started) => accept.judge(contract, { value: value(met, started), checks: unit ? [{ check: 'unit', result: unit, message: 'm' }] : [], hidden: hidden.map(result => ({ item: 'a', result })) })[0].met;
  assert.equal(judge('yes', 'passed'), 'yes');
  assert.equal(judge('yes', 'failed'), 'no', 'nobody talks a failed check away');
  assert.equal(judge('no', 'passed'), 'no', 'a passed check does not outweigh what the session saw');
  assert.equal(judge('yes', 'passed', ['passed', 'failed']), 'no');
  assert.equal(judge('yes', 'passed', ['not_run']), 'unproven');
  assert.equal(judge('yes', 'not_run'), 'unproven');
  assert.equal(judge('yes', null), 'unproven');
  assert.equal(judge('unproven', 'passed'), 'unproven');
  assert.equal(judge('yes', 'passed', [], false), 'unproven', 'a product that did not start proves nothing');
});
