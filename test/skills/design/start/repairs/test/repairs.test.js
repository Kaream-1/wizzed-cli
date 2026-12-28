'use strict';
const test = require('node:test'), assert = require('assert');
const { text } = require('../src/repairs.js');
test('a repair as a line', () => assert.equal(text({ flat: 12, what: 'tap drips' }), '12: tap drips'));
