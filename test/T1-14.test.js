'use strict';
// R1-14: if the network fails during a claim, the result is "unknown" and no work starts until it is resolved. Here it is cut after the push
// was sent; T1-14-before.test.js cuts it before.
const test = require('node:test'), assert = require('assert');
const { NAME } = require('./devices.js');
const { networked, is } = require('./git-server.js');

test('T1-14 the network is cut after the push was sent: the claim is there, and nobody works before that is known', async t => {
  const { devices: [a, b], there, server } = await networked(t, ['a', 'b']);
  server.cut = 'after';
  const { claimId } = is(await a.wz(['claim', NAME]), 5, 'CLAIM_UNKNOWN').data.claim;
  assert.equal(there().claimId, claimId);
  server.cut = null;
  is(await a.wz(['claim', NAME]), 3, 'CLAIM_PENDING');
  assert.equal((await a.wz(['claim', NAME, '--status'])).data.pending.claimId, claimId);
  is(await a.wz(['check', '--final']), 4, 'NO_CLAIM');
  is(await b.wz(['claim', NAME]), 3, 'HELD');
  server.cut = 'all';
  is(await a.wz(['claim', NAME, '--resolve']), 5, 'CLAIM_UNKNOWN');
  server.cut = null;
  const pushes = server.pushes, won = is(await a.wz(['claim', NAME, '--resolve']), 0);
  assert.equal(won.data.claim.claimId, claimId); assert.ok(won.data.worktree); assert.equal(server.pushes, pushes);
  is(await a.wz(['claim', NAME, '--resolve']), 3, 'NOTHING_PENDING');
  is(await a.wz(['claim', NAME, '--release']), 0); assert.equal(there(), null);
});
