'use strict';
// R4-20: a run writes a run record as it goes, so that a crash loses at most the last step.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject, NAME } = require('./run-project.js');

test('T4-20 wz is ended by force while its session works: the record is there, and the next run goes on from the last commit', async t => {
  const p = await runProject(t, { work: [{ files: { 'p-1/a.txt': 'one\n' }, end: true }, { files: { 'p-1/b.txt': 'two\n' } }] });
  await p.runApart();
  const before = await p.entries();
  assert.deepEqual(before.map(e => `${e.action} ${e.phase}`), ['claim intent', 'claim result', 'worktree intent', 'worktree result', 'record note', 'session-start intent']);
  assert.ok(before.every((e, i) => e.seq === i + 1 && e.process));
  assert.equal(p.claimed(), true);
  const claim = JSON.parse(fs.readFileSync(p.at('state', 'claims', NAME, 'p-1.json'), 'utf8')), place = before[3].result.place;

  const r = p.ok(await p.run()).data;
  assert.deepEqual([r.claimId, r.branch, path.resolve(r.worktree), r.state], [claim.claimId, claim.branch, path.resolve(place), 'finished']);
  assert.equal(p.git('rev-list', '--count', `main..${r.branch}`), '2', 'the commit of the first session was kept');
  assert.equal(fs.existsSync(path.join(place, 'too-late.txt')), false, 'the first session did not go on without its wz');
  assert.equal(p.agent.seen('session').length, 2);
  const after = await p.entries();
  assert.deepEqual(after.slice(0, before.length), before, 'the record is only added to');
  // What the run that was cut off left comes first: what its session did, then the handoff.
  assert.deepEqual([after[6].action, after[6].phase, after[6].result.files], ['activity', 'note', [{ path: 'p-1/a.txt', change: 'created' }]]);
  assert.deepEqual([after[7].action, after[8].result.state, after[8].result.next], ['record', 'continue', 'session']);
  assert.equal(p.claimed(), false);
});
