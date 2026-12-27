'use strict';
// R1-13, all but the command `wz handoff`, which comes with WP4.05: after a takeover, the old holder can no longer change the result of the
// package. That is why this file does not have the number of the requirement.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git, copyTree, filesIn } = require('./helpers.js');
const { NAME, makeDevices } = require('./devices.js');
const { node } = require('./claimed-project.js');

const HALF_HOUR = 31 * 60;
const change = p => { p.checks = [node('unit', '0')]; p.needs = {}; delete p.impact; };
const evidence = d => { const at = path.join(d.home, '.wizzed', 'records', 'evidence'); return fs.existsSync(at) ? filesIn(at).length : 0; };
const commit = (cwd, file, text) => { fs.writeFileSync(path.join(cwd, file), text); git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', `step ${file}`); return git(cwd, 'rev-parse', 'HEAD'); };

test('an old holder that wakes up changes nothing any more', async t => {
  const { devices: [a, b], there, bare, folder } = makeDevices(t, ['a', 'b'], { change });
  const first = await a.wz(['claim', NAME]);
  assert.equal(first.exitCode, 0, JSON.stringify(first.errors));
  const place = first.data.worktree, old = first.data.claim;
  assert.match(old.branch, /^wz\/p-1\/[0-9a-f]{8}$/); assert.equal(git(place, 'branch', '--show-current'), old.branch);
  const pushed = commit(place, 'pushed.txt', 'one\n');
  git(place, 'push', '-q', 'origin', old.branch);
  commit(place, 'kept.txt', 'never pushed\n');
  const checked = await a.wz(['check'], {}, place);
  assert.equal(checked.data.recordedFor, NAME); const records = evidence(a); assert.ok(records > 0);

  assert.deepEqual((await b.wz(['claim', NAME])).codes, ['HELD']);
  assert.deepEqual((await b.wz(['claim', NAME, '--takeover'])).codes, ['TAKEOVER_WAIT']);
  const taken = await b.wz(['claim', NAME, '--takeover'], { TEST_LATER: HALF_HOUR });
  assert.equal(taken.exitCode, 0, JSON.stringify(taken.errors));
  assert.equal(taken.data.claim.takenOverFrom, old.claimId); assert.notEqual(taken.data.claim.branch, old.branch);
  // The new branch begins at the last commit that was pushed. What never was is lost to the new holder, and kept where it is.
  assert.equal(git(taken.data.worktree, 'rev-parse', 'HEAD'), pushed);
  assert.equal(there().claimId, taken.data.claim.claimId);

  // The old holder wakes up. Each command is tried as its first one, so its state is put back in between.
  const home = path.join(a.home, '.wizzed', 'state'), asleep = path.join(folder, 'asleep');
  copyTree(home, asleep);
  for (const words of [['claim', NAME, '--renew'], ['claim', NAME, '--release'], ['check'], ['review']]) {
    fs.rmSync(home, { recursive: true }); copyTree(asleep, home);
    const woken = await a.wz(words, {}, place);
    assert.equal(woken.exitCode, 3); assert.deepEqual(woken.codes, ['CLAIM_LOST'], words.join(' ')); assert.equal(evidence(a), records);
    assert.equal(there().claimId, taken.data.claim.claimId);
  }
  for (const [words, code] of [[['--renew'], 'NOT_HELD'], [[], 'HELD']]) {
    const r = await a.wz(['claim', NAME, ...words], {}, place);
    assert.equal(r.exitCode, 3, words.join()); assert.deepEqual(r.codes, [code]);
  }
  assert.ok(fs.existsSync(path.join(place, 'kept.txt')));
  // A plain push reaches only its own branch.
  git(place, 'push', '-q', 'origin', old.branch);
  assert.equal(git(taken.data.worktree, 'rev-parse', 'HEAD'), pushed);
  assert.equal(git(bare('project.git'), 'for-each-ref', '--format=%(refname:short)', 'refs/heads/wz'), old.branch);
  assert.equal(there().claimId, taken.data.claim.claimId);

  // The new holder works on, and gives the package back.
  const works = await b.wz(['check'], {}, taken.data.worktree);
  assert.equal(works.exitCode, 0, JSON.stringify(works.errors)); assert.equal(works.data.recordedFor, NAME);
  assert.equal((await b.wz(['claim', NAME, '--release'])).exitCode, 0); assert.equal(there(), null);
});

test('a session that is gone is taken over on the same device', async t => {
  const { devices: [a], there } = makeDevices(t, ['a'], { change });
  const first = await a.wz(['claim', NAME]), other = { WZ_SESSION: 'another' };
  assert.deepEqual((await a.wz(['claim', NAME, '--takeover'], other)).codes, ['TAKEOVER_WAIT']);
  const r = await a.wz(['claim', NAME, '--takeover'], { ...other, TEST_LATER: HALF_HOUR });
  assert.equal(r.exitCode, 0, JSON.stringify(r.errors)); assert.equal(there().session, 'another'); assert.equal(r.data.claim.takenOverFrom, first.data.claim.claimId);
  assert.deepEqual((await a.wz(['claim', NAME, '--renew'])).codes, ['HELD']);
});
