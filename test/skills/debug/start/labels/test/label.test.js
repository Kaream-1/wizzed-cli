'use strict';
const test = require('node:test'), assert = require('assert');
const { label, linesOf } = require('../src/label.js');

const ana = { name: 'Ana Berg', street: 'Hill Road 4', town: '1020 Northport' };

test('a label has a line for each part', () => assert.equal(label(ana).split('\n').length, 5));

test('a long text goes on in the next line', () => {
  assert.deepEqual(linesOf('Society of the Friends of Old Steam Engines'), ['Society of the Friends of Old', 'Steam Engines']);
  assert.deepEqual(linesOf('x'.repeat(31)), ['x'.repeat(30), 'x']);
});

test('the country stands last, in capital letters', () => assert.match(label({ ...ana, country: 'Norway' }).split('\n').at(-2), /^\| NORWAY +\|$/));

test('an address without a town is refused', () => assert.throws(() => label({ ...ana, town: ' ' }), /no town/));

test('two labels in a row have nothing of each other', () => { label({ ...ana, country: 'Norway' }); assert.doesNotMatch(label({ ...ana, name: 'Ben' }), /Ana|NORWAY/); });
