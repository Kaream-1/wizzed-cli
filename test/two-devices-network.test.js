'use strict';
// R1-14 with real devices and a real Git host: the network of one device is cut while it claims. T1-14 tests the same on one computer.
const test = require('node:test'), assert = require('assert');
const { skip, withProject, is } = require('./real-devices.js');

test('T1-14 cut after the push was sent: the claim is there, and the device says that nobody knows', { skip }, async t => {
  const { devices: [a, b], name, ref, there } = await withProject(t);
  for (const [one, other, p] of [[a, b, name('after-a')], [b, a, name('after-b')]]) {
    is(await one.wz(['claim', name(`warm-${one.name}`)]), 0);
    await one.cut('after', ref(p));
    const { claimId } = is(await one.wz(['claim', p]), 5, 'CLAIM_UNKNOWN').data.claim;
    assert.equal(there()[p].claimId, claimId);
    await one.cut(null);
    is(await one.wz(['claim', p]), 3, 'CLAIM_PENDING'); is(await other.wz(['claim', p]), 3, 'HELD');
    assert.equal(is(await one.wz(['claim', p, '--resolve']), 0).data.claim.claimId, claimId);
    is(await one.wz(['claim', p, '--release']), 0); assert.equal(there()[p], undefined);
  }
});

test('T1-14 cut before the push was sent: nothing is there, and the other device may be faster', { skip }, async t => {
  const { devices: [a, b], name, ref, there } = await withProject(t);
  for (const [one, other, p] of [[a, b, name('before-a')], [b, a, name('before-b')]]) {
    is(await one.wz(['claim', name(`warm-${one.name}`)]), 0);
    await one.cut('all'); is(await one.wz(['claim', p]), 5, 'COORDINATION_UNREACHABLE');
    await one.cut('before', ref(p)); is(await one.wz(['claim', p]), 5, 'CLAIM_UNKNOWN'); assert.equal(there()[p], undefined);
    await one.cut(null);
    const { claimId } = is(await other.wz(['claim', p]), 0).data.claim;
    is(await one.wz(['claim', p, '--resolve']), 3, 'HELD'); assert.equal(there()[p].claimId, claimId);
  }
});
