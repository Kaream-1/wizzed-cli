'use strict';
// E2-01: every action with an outside effect has an "intent" and a "result" line in the journal. Ten points in all: see cut-off.js.
const { test } = require('node:test');
const { cutOff } = require('./cut-off.js');

test('TE2-01 wz is ended by force at five points until the session works: the next run comes to the same end, and nothing happens twice', t => cutOff(t, [1, -2, 3, -4, 6]));
