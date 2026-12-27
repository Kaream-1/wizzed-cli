'use strict';
// R4-30: before work starts, every finished package that it needs is proven for the present commit.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { stateProject, proofs, NAME } = require('./state-project.js');

const chain = { 'p-1': { touches: ['p-1/**', 'shared/**'] }, 'p-2': { needs: ['p-1'] }, 'p-3': { needs: ['p-2'] } };
const evidence = (p, id) => { const place = p.at('records', 'evidence', NAME, id); return fs.readdirSync(place).map(f => JSON.parse(fs.readFileSync(path.join(place, f), 'utf8'))); };

test('T4-30 a finished package is broken by a later change: whoever needs it is refused, and the reason names it', async t => {
  const p = await stateProject(t, { packages: chain });
  await p.work('p-1'); await p.work('p-2', { files: { 'p-2/a.txt': '2\n' } });
  p.commit({ 'shared/x.txt': 'x', 'broken-by-somebody': '' }, 'by hand');
  p.git('checkout', '-q', '-b', 'wz/p-3/1');
  const r = await p.wz('three', 'claim', 'p-3');
  assert.deepEqual([r.exitCode, r.errors.map(e => e.code), r.data.needs], [3, ['NEED_NOT_VERIFIED'], [{ package: 'p-1', known: 'contradicted' }]], r.errors[0].message);
  assert.match(r.errors[0].message, /^p-3 needs p-1, which is broken: unit failed at /); assert.match(r.errors[0].hint, /repair comes first: wz claim p-1/);
  assert.equal(fs.existsSync(p.at('state', 'claims', NAME, 'p-3.json')), false);
  assert.deepEqual(evidence(p, 'p-1').filter(e => e.repeated).map(e => [e.result, e.ranIn, e.commit]), [['failed', 'clean_copy', p.git('rev-parse', 'HEAD')]]);
  assert.deepEqual(fs.readdirSync(p.at('state', 'claims', NAME)), [], 'the claim for the checks is given back');

  // The repair: after it the way is free, without running anything again.
  p.git('checkout', '-q', 'main'); const { differences } = (await p.wz(null, 'state')).data;
  for (const d of differences) p.ok(await p.wz(null, 'state', 'p-1', '--answer', d.key, d.kind === 'unexplained_commit' ? 'adopt' : 'repair'));
  p.git('checkout', '-q', '-b', 'wz/p-1/2'); p.ok(await p.wz('again', 'claim', 'p-1')); p.commit({ 'broken-by-somebody': null }, 'Repair'); p.ok(await p.wz('again', 'check', '--final'));
  p.ok(await p.wz('again', 'claim', 'p-1', '--release')); p.git('checkout', '-q', 'main'); p.git('merge', '-q', '--no-ff', '-m', 'Merge', 'wz/p-1/2');
  p.git('checkout', '-q', '-B', 'wz/p-3/1');
  assert.deepEqual(p.ok(await p.wz('three', 'claim', 'p-3')).data.checkedAgain, []);
});

test('T4-30 changed files, but still in order: the checks run again, and the claim is given', async t => {
  const p = await stateProject(t, { packages: chain });
  await p.work('p-1'); await p.work('p-2');
  const commit = p.commit({ 'shared/x.txt': 'x' }, 'by hand');
  p.git('checkout', '-q', '-b', 'wz/p-3/1');
  const r = p.ok(await p.wz('three', 'claim', 'p-3'));
  assert.deepEqual(r.data.checkedAgain, [{ package: 'p-1', commit, proven: true }]);
  assert.match(r.text, /checked again: p-1/);
  p.git('checkout', '-q', 'main');
  assert.deepEqual(p.known(await p.wz(null, 'state')), { 'p-1': 'verified', 'p-2': 'verified', 'p-3': null });
  assert.deepEqual(p.git('branch', '--format=%(refname:short)').split('\n'), ['main', 'wz/p-1/1', 'wz/p-2/1', 'wz/p-3/1'], 'checking again is not work on that package');
});

test('T4-30 a need that is not finished, not in this branch or not there', async t => {
  const p = await stateProject(t, { packages: { ...chain, 'p-4': { needs: ['p-9'] }, 'p-5': { needs: ['p-6'] }, 'p-6': { needs: ['p-5'], acceptance: proofs('unit', 'more') } } });
  const why = async (id, session = 'any') => { const r = await p.wz(session, 'claim', id); return [r.exitCode, ...r.errors.map(e => e.message)]; };
  await p.work('p-1', { merge: false });
  p.git('checkout', '-q', '-b', 'other', 'main');
  assert.deepEqual((await why('p-4')), [3, 'p-4 needs p-9, which has no package file here']);
  assert.match((await why('p-2'))[1], /^p-2 needs p-1, which is proven at [0-9a-f]{12}, but its work is not in [0-9a-f]{12}$/);
  assert.match((await why('p-5'))[1], /^p-5 needs p-6, which is not finished: 0 of 2 criteria are proven$/, 'a circle ends');
  assert.equal(evidence(p, 'p-1').length, 1, 'nothing ran where the work is missing');
  // On a branch that starts at the work it is proven.
  p.git('checkout', '-q', '-b', 'wz/p-2/1', 'wz/p-1/1'); p.ok(await p.wz('two', 'claim', 'p-2'));
});

test('T4-30 wz state --verify runs the checks of all that is out of date again, once, and names only the broken one', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {}, 'p-2': {}, 'p-3': { acceptance: proofs('more') } }, change(c) { c.checks[0].when = ['nothing']; c.checks[1].run = [process.execPath, '-e', 'process.exit(require("fs").existsSync("p-3/worse") ? 1 : 0)']; } });
  await p.work('p-1'); await p.work('p-2'); await p.work('p-3', { names: ['more'] });
  p.commit({ 'p-1/b.txt': 'x', 'p-2/b.txt': 'x', 'p-3/worse': 'x' }, 'by hand');
  assert.deepEqual(p.known(await p.wz(null, 'state')), { 'p-1': 'out_of_date', 'p-2': 'out_of_date', 'p-3': 'out_of_date' });
  const r = await p.wz(null, 'state', '--verify');
  assert.deepEqual(p.known(r), { 'p-1': 'verified', 'p-2': 'verified', 'p-3': 'contradicted' });
  assert.deepEqual(p.kinds(r), ['finished_without_evidence p-3', 'unexplained_commit -']);
  assert.equal(fs.readdirSync(p.at('logs', NAME)).length, 2, 'each check ran once for all of them');
});
