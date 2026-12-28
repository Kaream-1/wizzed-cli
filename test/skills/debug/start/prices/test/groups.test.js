'use strict';
const test = require('node:test'), assert = require('assert');
const { offer } = require('../src/offer.js');

test('a school pays less from 10 pieces on', () => {
  assert.equal(offer({ article: 'poster', count: 9, group: 'school' }).goods, 6300);
  assert.equal(offer({ article: 'poster', count: 10, group: 'school' }).goods, 5950);
});

test('a dealer pays nothing for sending', () => assert.deepEqual(offer({ article: 'card', count: 5, group: 'dealer' }), { goods: 200, sending: 0, all: 200 }));

test('an unknown group is refused', () => assert.throws(() => offer({ article: 'card', count: 5, group: 'friends' }), /no group/));
