'use strict';
const test = require('node:test'), assert = require('assert');
const { cents, show } = require('../src/money.js'), sales = require('../src/sales.js');

const TEXT = '# opened 2026-03-02\n2026-03-02;Tea;2;3.40\n2026-03-02;Sugar;3;1.15\n';

test('prices become cents and come back', () => {
  assert.equal(cents('1.15'), 115);
  assert.equal(cents('0.10') + cents('0.20'), cents('0.30'));
  assert.equal(show(1130), '11.30');
});

test('sales are read, notes are not', () => assert.deepEqual(sales.read(TEXT), [
  { day: '2026-03-02', article: 'Tea', count: 2, cents: 340 }, { day: '2026-03-02', article: 'Sugar', count: 3, cents: 115 },
]));

test('sum and best', () => {
  assert.equal(sales.sum(sales.read(TEXT)), 1025);
  assert.equal(sales.best(sales.read(TEXT)), 'Tea');
});
