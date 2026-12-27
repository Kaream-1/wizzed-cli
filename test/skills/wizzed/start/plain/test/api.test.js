'use strict';
const test = require('node:test'), assert = require('assert'), path = require('path');
const server = require('../api/server.js');

test('answers with the weeks', async () => {
  const s = server(path.join(__dirname, '..', 'hours.txt'));
  await new Promise(done => s.listen(0, '127.0.0.1', done));
  try {
    const answer = await fetch(`http://127.0.0.1:${s.address().port}/weeks`);
    assert.equal(answer.status, 200); assert.deepEqual(Object.keys(await answer.json()), ['2026-01-05', '2026-01-12']);
  } finally { s.close(); }
});
