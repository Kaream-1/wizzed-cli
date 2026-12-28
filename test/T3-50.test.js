'use strict';
// R3-50: a design with a critical part answers seven failure questions, and each answer is a criterion, a risk that the owner sees, or a line
// that says why it does not apply. A sample application has one planted gap for each question: what the criteria ask for finds all seven.
const test = require('node:test'), assert = require('assert');
const design = require('../core/design.js');
const { readRecord } = require('../core/qualities.js');
const { contract } = require('./objective-project.js');
const { RECORD, SMALL } = require('./design-record.js');
const { GAPS, QUESTIONS, tryAll } = require('./failure-app.js');

const profile = { checks: [{ id: 'unit', run: ['node', '--test'], cwd: '.' }], classes: { protected: [] }, facts: {} }, works = new Map([['obj-1', contract().acceptance]]);
const faults = text => design.judge(design.read(text), readRecord(text), { profile, works }, 'd.md').faults.map(f => f.message);
const TABLE = RECORD.slice(RECORD.indexOf('| Failure |')), only = (brings, more = TABLE) => `${SMALL.replace('Brings: nothing', `Brings: ${brings}\nFor: obj-1`)}\n${more}`;

test('T3-50: critical parts are asked, and nothing else is', () => {
  for (const brings of ['background work', 'irreplaceable data']) { assert.deepEqual(faults(only(brings)), [], brings); assert.equal(faults(only(brings, '')).length, 1, brings); }
  for (const brings of ['payments', 'messages', 'ai actions']) assert.ok(faults(only(brings, '')).some(f => f.includes('"Failure | What happens | Who notices | Becomes"')), brings);
  assert.deepEqual(faults(SMALL), []);
});
test('T3-50: each of the seven questions is answered once, with who notices it', () => {
  const said = (from, to) => { assert.ok(TABLE.includes(from), from); return faults(only('background work', TABLE.replace(from, () => to))); };
  for (const row of TABLE.split('\n').filter(l => /^\| (?!Failure|---)/.test(l))) assert.deepEqual(said(`${row}\n`, ''), [`does not answer "${row.split('|')[1].trim().toLowerCase()}"`]);
  assert.deepEqual(said('| Twice | One picture | Nobody needs to |', '| Twice | One picture | – |'), ['"Twice" does not say who notices it, and where']);
  assert.deepEqual(said('does not apply: each picture stands alone', 'does not apply: no'), ['"Wrong order" does not apply, and no reason is given']);
  for (const clear of ['| slow: the disk is busy |', '| Slow (the disk) |']) assert.deepEqual(said('| Slow |', clear), [], clear);
  assert.deepEqual(said('| Slow |', '| Slow or late |'), ['does not answer "slow"']);
  assert.deepEqual(said('| Slow |', '| Fails |'), ['answers "fails" 2 times', 'does not answer "slow"']);
});

test('T3-50: what the criteria ask for finds each planted gap, and only that one', async () => {
  assert.deepEqual(QUESTIONS, ['fails', 'slow', 'wrong result', 'twice', 'wrong order', 'gone for good', 'too fast']);
  assert.deepEqual(await tryAll(), [], 'without a gap nothing is found');
  for (const gap of GAPS) assert.deepEqual(await tryAll(gap), [gap]);
});
