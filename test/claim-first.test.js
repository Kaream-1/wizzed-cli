'use strict';
// The first claim in an empty coordination repository. A Git host such as GitHub makes the first branch that it gets its main one, and lets
// nobody delete that one: seen there on 28 December 2026. A hook does the same here.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { NAME, BRANCH, makeDevices } = require('./devices.js');

const HOOK = '#!/bin/sh\ngit rev-parse -q --verify HEAD >/dev/null && exit 0\nread old new ref\ngit symbolic-ref HEAD "$ref"\n';
function likeGitHub(t, names) {
  const made = makeDevices(t, names), at = made.bare('coordination.git');
  fs.mkdirSync(path.join(at, 'hooks'), { recursive: true }); fs.writeFileSync(path.join(at, 'hooks', 'post-receive'), HOOK, { mode: 0o755 });
  return { ...made, refs: () => git(at, 'for-each-ref', '--format=%(refname)').split('\n').filter(Boolean), main: () => git(at, 'symbolic-ref', 'HEAD'), set: ref => git(at, 'symbolic-ref', 'HEAD', ref) };
}

test('the first claim of all can be given back, also if two devices begin at once', async t => {
  const { devices, refs, main, there } = likeGitHub(t, ['a', 'b']), all = await Promise.all(devices.map(d => d.wz(['claim', NAME])));
  assert.deepEqual(all.map(r => r.exitCode).sort(), [0, 3], JSON.stringify(all.map(r => r.errors)));
  assert.equal(main(), 'refs/heads/main'); assert.deepEqual(refs(), [BRANCH, 'refs/heads/main']);
  const released = await devices[all[0].exitCode ? 1 : 0].wz(['claim', NAME, '--release']);
  assert.equal(released.exitCode, 0, JSON.stringify(released.errors)); assert.equal(there(), null); assert.deepEqual(refs(), ['refs/heads/main']);
});

test('a repository whose main branch is a claim says so, and the claim stays', async t => {
  const { devices: [a], set, there } = likeGitHub(t, ['a']);
  assert.equal((await a.wz(['claim', NAME])).exitCode, 0);
  set(BRANCH);
  const r = await a.wz(['claim', NAME, '--release']);
  assert.equal(r.exitCode, 5); assert.deepEqual(r.codes, ['COORDINATION_REFUSED']); assert.match(r.errors[0].message, /current branch/); assert.ok(there());
  set('refs/heads/main');
  assert.equal((await a.wz(['claim', NAME, '--release'])).exitCode, 0); assert.equal(there(), null);
});
