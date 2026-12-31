import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '../src/commands/index.ts';
import { open } from '../src/office.ts';

const say = (name: string, ...words: string[]): string => commands[name]!(open(), words);

test('a bill names pieces, total and time to pay', () => {
  assert.equal(say('invoice', '1'), 'Invoice 1 of 02.03.2026\nAna Lind, Kiel (DE)\n10 x bolt: 2.50\n1 x drill: 89.00\nTotal: 91.50\nTo pay within 14 days');
});

test('a label names address and weight', () => {
  assert.equal(say('label', '1'), 'Ana Lind, Kiel (DE)\n2.5 kg');
});

test('freight is free from 100.00', () => {
  assert.equal(say('freight', '1'), 'Freight: 6.90');
  assert.equal(say('freight', '3'), 'Freight: free');
});

test('a step takes back or sends an order', () => {
  assert.equal(say('cancel', '1'), 'order 1 is cancelled');
  assert.equal(say('batch', 'cancel 1; send 4'), 'order 1 is cancelled\norder 4 is sent');
});

test('what is not there is refused', () => {
  assert.throws(() => say('invoice', '9'), /no order 9/);
  assert.throws(() => say('batch', 'paint 1'), /no step "paint"/);
});
