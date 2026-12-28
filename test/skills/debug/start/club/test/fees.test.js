'use strict';
const test = require('node:test'), assert = require('assert');
const { addDays, addMonths } = require('../src/dates.js'), fees = require('../src/fees.js'), { letter } = require('../src/letters.js');

const ana = { name: 'Ana', joined: '2025-06-12', fee: 1200 }, ben = { name: 'Ben', joined: '2025-10-01', fee: 1200 };

test('days and months are added, also over the end of a year', () => {
  assert.equal(addDays('2025-12-30', 3), '2026-01-02');
  assert.equal(addMonths('2025-12-15', 1), '2026-01-15');
});

test('the fee is due on the day of joining, each month', () => {
  assert.equal(fees.nextDue(ana, '2025-06-12'), '2025-06-12');
  assert.equal(fees.nextDue(ana, '2025-06-13'), '2025-07-12');
  assert.deepEqual(fees.dueIn([ana, ben], '2026-02'), [{ name: 'Ben', day: '2026-02-01' }, { name: 'Ana', day: '2026-02-12' }]);
});

test('nobody pays before joining', () => assert.deepEqual(fees.dueIn([ana, ben], '2025-09'), [{ name: 'Ana', day: '2025-09-12' }]));

test('a trial lasts three months', () => assert.equal(fees.trialEnds(ben), '2026-01-01'));

test('the letter names the fee and both days', () => assert.equal(letter(ana, '2026-02-02'), 'Dear Ana, your fee of 12.00 is due on 2026-02-12. Please pay until 2026-02-26.'));
