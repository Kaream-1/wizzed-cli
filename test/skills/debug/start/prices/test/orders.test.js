'use strict';
const test = require('node:test'), assert = require('assert');
const { offer } = require('../src/offer.js');

test('a small order costs its price and the sending', () => assert.deepEqual(offer({ article: 'card', count: 3 }), { goods: 120, sending: 490, all: 610 }));

test('from 10 pieces on everybody pays 5 % less', () => assert.equal(offer({ article: 'card', count: 10 }).goods, 380));

test('from 100 pieces on everybody pays 10 % less', () => assert.equal(offer({ article: 'card', count: 100 }).goods, 3600));

test('a large order is sent for nothing', () => assert.equal(offer({ article: 'flag', count: 2 }).sending, 0));
