'use strict';
const test = require('node:test'), assert = require('assert');
const { read, weeks } = require('../src/weeks.js');

test('adds up the hours of a week', () => {
  assert.deepEqual(weeks(read('2026-01-05 Mia 7.5\n2026-01-06 Jon 4\n2026-01-12 Mia 6\n')), { '2026-01-05': 11.5, '2026-01-12': 6 });
});
