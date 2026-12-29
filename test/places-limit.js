'use strict';
// Loaded before wz by T4-66: a shorter time limit, so that the test of an engine that hangs does not wait for the usual one.
if (process.env.TEST_SECONDS && /wz\.js$|cli\.js$/.test(process.argv[1] ?? '')) require('../core/places.js').LIMIT.seconds = +process.env.TEST_SECONDS;
