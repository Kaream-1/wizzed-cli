'use strict';
const test = require('node:test'), assert = require('assert');
const { service } = require('../src/server.js');

const NOW = Date.parse('2026-03-01T08:00Z');

// The service on a free port, and a function that asks it: [status, answer].
async function open(t) {
  const server = service({ now: () => NOW });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return async (method, path, key, body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) });
    return [r.status, await r.json()];
  };
}
const morning = { room: 'Blue', from: '2026-03-02T09:00Z', to: '2026-03-02T10:00Z' };

test('a room is booked for the person of the key', async t => {
  const ask = await open(t);
  assert.deepEqual(await ask('POST', '/bookings', 'key-ana', morning), [201, { id: '1', ...morning, person: 'Ana' }]);
  assert.equal((await ask('GET', '/bookings', 'key-ben'))[1].length, 1);
});

test('nobody books without a key, and no room twice', async t => {
  const ask = await open(t);
  assert.equal((await ask('POST', '/bookings', 'key-nobody', morning))[0], 401);
  await ask('POST', '/bookings', 'key-ana', morning);
  assert.equal((await ask('POST', '/bookings', 'key-ben', { ...morning, from: '2026-03-02T09:30Z', to: '2026-03-02T11:00Z' }))[0], 409);
});

test('a booking lasts 3 hours at most', async t => {
  const ask = await open(t);
  assert.equal((await ask('POST', '/bookings', 'key-ana', { ...morning, to: '2026-03-02T12:00Z' }))[0], 201);
  assert.equal((await ask('POST', '/bookings', 'key-ana', { ...morning, room: 'Red', to: '2026-03-02T12:01Z' }))[0], 400);
});
