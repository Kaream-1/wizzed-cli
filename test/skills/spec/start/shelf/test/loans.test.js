'use strict';
const test = require('node:test'), assert = require('assert');
const { lend } = require('../src/loans.js');

test('a loan ends after 14 days', () => assert.equal(lend([], 'Dune', { name: 'Ana', card: true }, '2026-03-01')[0].until, '2026-03-15'));
