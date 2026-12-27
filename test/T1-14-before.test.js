'use strict';
// R1-14, second half: the network is cut before the push was sent. In a file of its own, so that both halves can run side by side.
const test = require('node:test'), assert = require('assert');
const { NAME } = require('./devices.js');
const { networked, is } = require('./git-server.js');

test('T1-14 the network is cut before the push was sent: the same claim is sent again, or somebody else was faster', async t => {
  const { devices: [a, b], there, server } = await networked(t, ['a', 'b']);
  // Without any network nothing is sent, so nothing is open either.
  server.cut = 'all';
  is(await a.wz(['claim', NAME]), 5, 'COORDINATION_UNREACHABLE');
  server.cut = 'before';
  const { claimId } = is(await a.wz(['claim', NAME]), 5, 'CLAIM_UNKNOWN').data.claim;
  assert.equal(there(), null);
  is(await a.wz(['claim', NAME, '--resolve']), 5, 'CLAIM_UNKNOWN');
  server.cut = null;
  assert.equal(is(await a.wz(['claim', NAME, '--resolve']), 0).data.claim.claimId, claimId); assert.equal(there().claimId, claimId);
  is(await a.wz(['claim', NAME, '--release']), 0);

  server.cut = 'before';
  is(await a.wz(['claim', NAME]), 5, 'CLAIM_UNKNOWN');
  server.cut = null;
  const winner = is(await b.wz(['claim', NAME]), 0).data.claim;
  is(await a.wz(['claim', NAME, '--resolve']), 3, 'HELD');
  assert.equal(there().claimId, winner.claimId);
  // The lost claim is settled: the next answer is the ordinary one.
  is(await a.wz(['claim', NAME]), 3, 'HELD');
});
