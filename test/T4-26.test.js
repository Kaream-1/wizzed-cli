'use strict';
// R4-26: the state is rebuilt from Git, claims, records and the journal, and each item shows how it is known. Only "verified" is finished.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { stateProject, proofs } = require('./state-project.js');

test('T4-26 one item of each kind, and the same answer again without any copy', async t => {
  const p = await stateProject(t, { packages: { 'p-ok': {}, 'p-said': {}, 'p-old': {}, 'p-bad': {}, 'p-part': { acceptance: proofs('unit', 'more', 'third', 'fourth', 'fifth') }, 'p-new': {}, 'p-owner': { acceptance: proofs('unit', 'owner') } } });
  await p.work('p-ok');
  await p.work('p-said', { names: null });
  p.handoff('p-said', '# Handoff\nstate: finished\n');
  await p.work('p-old');
  const bad = await p.work('p-bad');
  await p.work('p-part', { names: ['unit', 'more', 'third'] });
  await p.work('p-owner');
  p.commit({ 'p-old/a.txt': 'changed by somebody\n' }, 'other work');
  p.git('revert', '--no-edit', bad.sha);

  const first = await p.wz(null, 'state');
  assert.deepEqual(p.known(first), { 'p-ok': 'verified', 'p-said': 'reported', 'p-old': 'out_of_date', 'p-bad': 'contradicted', 'p-part': null, 'p-new': null, 'p-owner': null });
  assert.deepEqual(first.data.packages.filter(x => x.finished).map(x => x.package), ['p-ok']);
  const one = id => first.data.packages.find(x => x.package === id);
  assert.deepEqual(one('p-part').proven, { have: 3, of: 5 }); assert.match(first.text, /p-part {2}3 of 5/);
  assert.deepEqual(one('p-owner').proven, { have: 1, of: 2 }, 'no check can prove what the owner decides');
  assert.ok(one('p-old').proof);
  assert.equal(one('p-said').reports[0].source, 'handoff');
  assert.match(first.text, /^Finished: 1 of 7 packages/);

  assert.equal(fs.existsSync(p.at('state', 'cache')), false, 'there is no copy that could be wrong');
  assert.deepEqual((await p.wz(null, 'state')).data, first.data);
});

test('T4-26 a report stays a report, in a handoff and in a commit message', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {}, 'p-2': {}, 'p-3': {} } });
  await p.work('p-1', { names: null, message: 'p-1 is done' });
  await p.work('p-2', { names: null, message: 'A part of p-2. Not all is done' });
  p.handoff('p-3', 'State: finished\n');
  let r = await p.wz(null, 'state');
  assert.deepEqual(p.known(r), { 'p-1': 'reported', 'p-2': null, 'p-3': 'reported' });
  assert.deepEqual(p.kinds(r), ['finished_without_commit p-3', 'finished_without_evidence p-1']);
  p.handoff('p-3', 'State: open\nNothing is finished\n');
  r = await p.wz(null, 'state', 'p-3');
  assert.deepEqual([r.exitCode, p.known(r)], [0, { 'p-3': null }]);
});

test('T4-26 a proof is compared by content: squash, rebase and a removed branch do not matter', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {}, 'p-2': {}, 'p-3': {}, 'p-4': {} } });
  // All changes of a branch as one commit.
  const one = await p.work('p-1', { merge: false });
  p.git('checkout', '-q', 'main'); p.git('merge', '-q', '--squash', one.branch); p.git('commit', '-qm', 'Title (#1)'); p.git('branch', '-qD', one.branch);
  // Two commits moved behind the present target.
  p.git('checkout', '-q', '-b', 'wz/p-2/1'); p.ok(await p.wz('s', 'claim', 'p-2'));
  p.commit({ 'p-2/a.txt': '1\n' }, 'first'); p.commit({ 'p-2/b.txt': '2\n' }, 'second'); await p.prove('p-2'); p.ok(await p.wz('s', 'claim', 'p-2', '--release'));
  p.git('checkout', '-q', 'main'); p.git('checkout', '-q', '-b', 'moved');
  await p.work('p-3');
  p.git('cherry-pick', 'wz/p-2/1~1', 'wz/p-2/1'); p.git('branch', '-qD', 'wz/p-2/1', 'moved');
  // A plain merge, and the branch is gone.
  const four = await p.work('p-4'); p.git('branch', '-qD', four.branch);
  let r = await p.wz(null, 'state');
  assert.deepEqual(p.known(r), { 'p-1': 'verified', 'p-2': 'verified', 'p-3': 'verified', 'p-4': 'verified' });
  assert.deepEqual([r.exitCode, p.kinds(r)], [0, []], 'and nobody is asked anything');

  // Taken out, and put back in.
  p.git('revert', '--no-edit', '-m', '1', 'HEAD');
  assert.equal(p.known(await p.wz(null, 'state'))['p-4'], 'contradicted');
  p.git('revert', '--no-edit', 'HEAD');
  r = await p.wz(null, 'state');
  assert.deepEqual([p.known(r)['p-4'], p.kinds(r)], ['verified', []]);
});

test('T4-26 a failure stands until a later commit is proven', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {} } });
  p.git('checkout', '-q', '-b', 'wz/p-1/1'); p.ok(await p.wz('s', 'claim', 'p-1'));
  p.commit({ 'p-1/a.txt': '1\n' }); await p.prove('p-1');
  assert.equal(p.known(await p.wz('s', 'state'))['p-1'], 'verified');
  p.commit({ 'p-1/a.txt': '2\n' }); await p.prove('p-1', ['unit'], 'failed');
  let r = await p.wz('s', 'state');
  assert.deepEqual([p.known(r)['p-1'], p.kinds(r)], ['out_of_date', []], 'work in progress contradicts nobody');
  await p.prove('p-1');
  assert.equal(p.known(await p.wz('s', 'state'))['p-1'], 'out_of_date', 'passed and failed at one commit is not proven');
  p.ok(await p.wz('s', 'claim', 'p-1', '--release'));
  r = await p.wz('s', 'state');
  assert.deepEqual([p.known(r)['p-1'], p.kinds(r)], ['contradicted', ['finished_without_evidence p-1']]);
  p.ok(await p.wz('s', 'state', '--answer', r.data.differences[0].key, 'repair'));
  p.ok(await p.wz('s', 'claim', 'p-1'));
  p.commit({ 'p-1/a.txt': '3\n' }); await p.prove('p-1');
  assert.equal(p.known(await p.wz('s', 'state'))['p-1'], 'verified');
});

test('T4-26 a proof holds only for the criteria that the package had then', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {}, 'p-2': {} } }), file = (id, ...acceptance) => p.packageFiles({ [id]: { acceptance } });
  const one = { id: 'a1', statement: 'works', proof: 'check:unit' };
  await p.work('p-1'); await p.work('p-2');
  // Other words around it, another ID and fewer criteria ask for nothing new.
  p.commit(p.packageFiles({ 'p-1': { title: 'Another title', acceptance: [{ ...one, id: 'first' }] } }), 'words');
  assert.deepEqual(p.known(await p.wz(null, 'state')), { 'p-1': 'verified', 'p-2': 'verified' });
  // One more demand with the same check: that check passed before anybody asked for this.
  p.commit(file('p-1', one, { id: 'a2', statement: 'also works with two', proof: 'check:unit' }), 'one more demand');
  let r = await p.wz(null, 'state');
  assert.deepEqual([p.known(r), r.data.packages[0].finished], [{ 'p-1': 'out_of_date', 'p-2': 'verified' }, false]);
  p.handoff('p-1', 'state: finished\n');
  r = await p.wz(null, 'state');
  const about = x => x.data.differences.filter(d => d.package === 'p-1'); // The two commits that changed package files are questions of their own.
  assert.deepEqual(about(r).map(d => d.kind), ['evidence_outdated']); assert.match(about(r)[0].message, /older than what it asks for now: a2/);
  // The same check at a commit that asks for it proves it.
  r = await p.wz(null, 'state', 'p-1', '--verify');
  assert.deepEqual([p.known(r), about(r)], [{ 'p-1': 'verified' }, []], JSON.stringify(r.errors));
});
