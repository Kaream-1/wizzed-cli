'use strict';
// R3-29: where a design has several customers, roles or messages from other systems, its criteria include forbidden attempts. They run
// against a started copy with two test accounts: a sample service has one planted gap for each.
const test = require('node:test'), assert = require('assert');
const design = require('../core/design.js');
const { readRecord } = require('../core/qualities.js');
const { RECORD, SMALL } = require('./design-record.js');
const { ATTEMPTS, start, attempt } = require('./attempts-app.js');

const profile = { checks: [{ id: 'unit', run: ['node', '--test'], cwd: '.' }], classes: { protected: [] }, facts: {} }, works = new Map([['obj-1', [{ id: 'a1', proof: 'check:unit' }, { id: 'a2', proof: 'session' }]]]);
const faults = text => design.judge(design.read(text), readRecord(text), { profile, works }, 'd.md').faults.map(f => f.message);
const TABLE = RECORD.slice(RECORD.indexOf('| Attempt |'), RECORD.indexOf('| Failure |')), only = (brings, table = TABLE) => `${SMALL.replace('Brings: nothing', `Brings: ${brings}\nFor: obj-1`)}\n${table}`;

test('T3-29: several customers, roles and messages ask for all five attempts', () => {
  assert.deepEqual([ATTEMPTS, faults(only('several customers'))], [['read', 'change', 'delete', 'forged message', 'repeated message'], []]);
  for (const brings of ['several customers', 'roles', 'messages']) assert.ok(faults(only(brings, '')).includes(`brings ${brings}, and has no table "Attempt | Expected | Becomes"`), brings);
  for (const row of TABLE.trim().split('\n').slice(2)) assert.deepEqual(faults(only('several customers', TABLE.replace(`${row}\n`, ''))), [`does not answer "${row.split('|')[1].trim().toLowerCase()}"`]);
  assert.deepEqual(faults(only('several customers', TABLE.replace('| Forged message | Refused | criterion a2 |', '| Forged message | – | does not apply: no other system sends anything |'))), []);
});
for (const gap of [undefined, ...ATTEMPTS]) test(`T3-29: against a started copy: ${gap ?? 'no gap'}`, async () => {
  const service = await start(gap);
  try { assert.deepEqual(await attempt(service.address), gap ? [gap] : []); } finally { await service.stop(); }
});
