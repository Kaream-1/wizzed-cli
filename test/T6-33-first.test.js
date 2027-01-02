'use strict';
// R6-33, step 1 by itself: it finds what anybody sees from outside, attacks nothing, and says so. In a file of its own, so that it runs beside the other one.
const test = require('node:test'), assert = require('assert');
const { copies, SECURITY, FIRST, SECOND, write, several } = require('./attacked-app.js');

test('T6-33 step 1 alone finds the five from outside and none of the others, and says that step 2 did not run', async t => {
  const look = copies(t, { before: write('security.json', SECURITY) });
  await several([...FIRST, ...SECOND.slice(0, 5), 'clean'], async given => {
    const f = given === 'clean' ? null : given, r = await look(f ? [f.id] : []), first = FIRST.includes(f);
    assert.equal(r.code, first ? 1 : 0, `${f?.id}: ${r.text}`); if (first) assert.match(r.text, f.says);
    assert.match(r.text, /step 2, attacking, did not run/); assert.match(r.text, /nobody tested whether one account reaches what belongs to another/);
  });
});
