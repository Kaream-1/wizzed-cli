'use strict';
const test = require('node:test'), assert = require('assert');
const items = require('../src/items.js');

const room = () => ({ settings: {}, items: [{ name: 'screws', count: 3 }, { name: 'bolts', count: 10 }] });

test('pieces are added, also of a new item', () => {
  const r = room();
  assert.equal(items.add(r, 'bolts', '2').count, 12);
  assert.equal(items.add(r, 'nuts', '7').count, 7);
});

test('no more is taken than there is', () => {
  const r = room();
  assert.equal(items.take(r, 'bolts', '10').count, 0);
  assert.throws(() => items.take(r, 'screws', '4'), /Only 3 of screws/);
  assert.equal(items.find(r, 'screws').count, 3);
});

test('a count is a whole number from 1 up', () => {
  for (const word of ['0', '-1', '1.5', 'two', '', undefined]) assert.throws(() => items.add(room(), 'bolts', word), /whole number/);
});

test('low shows what is below the limit', () => assert.deepEqual(items.low(room()).map(i => i.name), ['screws']));
