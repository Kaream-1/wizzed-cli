import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '../src/commands/index.js';
import { open } from '../src/marina.js';

const say = (name, ...words) => commands[name](open(), ...words);

test('a boat has a class and a berth that fits', () => {
  assert.equal(say('class', '1'), 'small');
  assert.equal(say('fits', '3', 'B1'), 'yes');
  assert.equal(say('fits', '3', 'A1'), 'no');
});

test('a stay costs its nights', () => {
  assert.equal(say('nights', '1'), '3 nights');
  assert.equal(say('price', '1'), '54.00 EUR');
});

test('a berth is taken while somebody is there', () => {
  assert.equal(say('free', 'A1', '2026-05-03', '2026-05-04'), 'taken');
  assert.equal(say('free', 'A1', '2026-07-01', '2026-07-04'), 'free');
});

test('a letter is signed', async () => assert.match(await say('letter', 'invoice', '1'), /^Invoice 1 for Ana Lind\n[^]*\nYour harbour office$/));

test('what is not there is refused', () => assert.throws(() => say('label', '9'), /There is no boat "9"/));
