'use strict';
// The planted places of test/plans/ (R3-43, R3-49): each one still fits into its plan, the plan without them has no fault, and what a reader once found in a sample plan stays in the instructions.
const test = require('node:test'), assert = require('assert'), fs = require('fs'), path = require('path');
process.argv[2] = 'crates'; // The tool reads the name of the sample when it is loaded.
const { planOf } = require('../Tools/try-plan.js'), { check } = require('../core/product-plan-check.js');

const planted = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'plans', 'crates', name), 'utf8')).planted, skill = (...f) => fs.readFileSync(path.join(__dirname, '..', 'skills', ...f), 'utf8');
const KINDS = ['missing', 'not-asked', 'contradiction', 'untestable', 'too-much'];

test('plan samples: the plan without planted places has no fault, and each planted place changes it', () => {
  assert.deepEqual(check(planOf().plan).errors, []);
  for (const file of ['faults.json', 'lessons.json']) for (const p of planted(file)) {
    assert.ok(KINDS.includes(p.kind), p.id); assert.ok(planOf(p.edits).done > 0, p.id);
  }
  const edits = planted('lessons.json').flatMap(p => p.edits); assert.equal(planOf(edits).done, edits.length);
});

test('plan samples: writer and reviewer hold the same five pairs of parts against each other', () => {
  assert.equal(planted('lessons.json').length, 5);
  for (const [who, text] of [['writer', skill('spec', 'product.md')], ['reviewer', skill('plan-review.md')]])
    for (const pair of [/each failure/i, /"Finished when".*"Acceptance"/, /an access, a right, a file/i, /reads only the scope/, /work it out/i]) assert.match(text, pair, `${who}: ${pair}`);
});
