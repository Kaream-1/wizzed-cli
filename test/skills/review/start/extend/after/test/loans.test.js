'use strict';
const test = require('node:test'), assert = require('assert');
const loans = require('../src/loans.js');

const shelf = () => ({ settings: {}, loans: [{ book: 'Dune', person: 'Ana', until: '2026-03-01' }, { book: 'Emma', person: 'Ben', until: '2026-02-10' }] });

test('a loan ends after the days of the settings', () => {
  assert.equal(loans.lend({ settings: { days: 7 }, loans: [] }, 'Dune', 'Ana', '2026-03-01').until, '2026-03-08');
});

test('a book is late from the day after its last day', () => {
  assert.deepEqual(loans.late(shelf(), '2026-03-01').map(l => l.book), ['Emma']);
  assert.deepEqual(loans.late(shelf(), '2026-03-02').map(l => l.book), ['Dune', 'Emma']);
});

test('without a setting a book is lent for 21 days, and extend moves the last day', () => {
  const s = { settings: {}, loans: [] };
  assert.equal(loans.lend(s, 'Dune', 'Ana', '2026-03-01').until, '2026-03-22');
  assert.equal(loans.extend(s, 'Dune', 7).until, '2026-03-29');
  assert.throws(() => loans.extend(s, 'Dune', 0));
});

test('the list is in the order of the titles', () => {
  assert.deepEqual(loans.list(shelf()).map(l => l.book), ['Dune', 'Emma']);
});
