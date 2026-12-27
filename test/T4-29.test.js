'use strict';
// R4-29, the recovery gate: a claim comes only after the recovery, with a record that counts only for the state it saw.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { stateProject, NAME } = require('./state-project.js');
const { check, load } = require('../core/schema-check.js');

const ids = (...names) => Object.fromEntries(names.map(n => [n, {}]));
const records = p => { const place = p.at('records', 'recovery', NAME); return fs.existsSync(place) ? fs.readdirSync(place).sort().map(f => JSON.parse(fs.readFileSync(path.join(place, f), 'utf8'))) : []; };
const claimed = (p, id) => fs.existsSync(p.at('state', 'claims', NAME, `${id}.json`));

test('T4-29 a clean state: one line and a record. A planted difference: refused until it is answered', async t => {
  const p = await stateProject(t, { packages: ids('p-1', 'p-2', 'p-3') });
  await p.work('p-1');
  p.git('checkout', '-q', '-b', 'wz/p-2/1');
  const clean = p.ok(await p.wz('two', 'claim', 'p-2')), [, record] = records(p);
  assert.equal(clean.text.split('\n').length, 1); assert.deepEqual(clean.warnings, []);
  assert.deepEqual(check(load('recovery'), record), []);
  assert.deepEqual([record.claimId, record.package, record.commit, record.target, record.heads['refs/heads/main'], record.differences], [clean.data.claim.claimId, 'p-2', p.git('rev-parse', 'HEAD'), p.git('rev-parse', 'main'), p.git('rev-parse', 'main'), []]);
  assert.ok(record.packageFile.target); assert.ok(record.journal.length === 0 || record.journal.every(j => j.seq > 0));
  p.ok(await p.wz('two', 'claim', 'p-2', '--release'));

  // Somebody changes files of p-2 on the target, and leaves files here.
  p.git('checkout', '-q', 'main'); p.commit({ 'p-2/x.txt': 'x' }, 'by hand'); p.git('checkout', '-q', '-b', 'wz/p-2/2'); p.write({ 'left.txt': 'x' });
  let r = await p.wz('two', 'claim', 'p-2');
  assert.equal(r.exitCode, 3); assert.equal(claimed(p, 'p-2'), false); assert.equal(records(p).length, 2);
  assert.deepEqual(r.data.differences.map(d => d.kind).sort(), ['uncommitted_files', 'unexplained_commit']);
  assert.ok(r.errors.every(e => e.code === 'DIFFERENCE' && /Only the owner/.test(e.hint)));
  const [files, commit] = ['uncommitted_files', 'unexplained_commit'].map(k => r.data.differences.find(d => d.kind === k).key);
  assert.equal((await p.wz('two', 'state', 'p-2', '--answer', files, 'adopt')).exitCode, 3, 'an agent does not decide about files of an unknown author');
  p.ok(await p.wz('two', 'state', '--answer', files, 'owner'));
  p.ok(await p.wz(null, 'state', 'p-2', '--answer', commit, 'adopt'));
  r = await p.wz('two', 'claim', 'p-2');
  assert.deepEqual([r.exitCode, r.data.differences.map(d => d.key)], [3, [files]], 'the question still waits for the owner');
  p.ok(await p.wz(null, 'state', 'p-2', '--answer', files, 'adopt'));
  r = p.ok(await p.wz('two', 'claim', 'p-2'));
  assert.deepEqual(records(p).at(-1).differences.map(d => [d.key, d.answer]), [[files, 'adopt']]);
  // Without a claim there is no evidence.
  assert.equal((await p.wz('three', 'check', '--final')).exitCode, 4);
});

test('T4-29 the record counts only for the state that it saw', async t => {
  const p = await stateProject(t, { packages: ids('p-1', 'p-2') });
  p.git('checkout', '-q', '-b', 'wz/p-1/1'); p.ok(await p.wz('one', 'claim', 'p-1'));
  p.commit({ 'p-1/a.txt': '1\n' });
  p.ok(await p.wz('one', 'check'));
  assert.equal(records(p).length, 1, 'own work is no change by somebody else');
  const pushed = commit => p.git('update-ref', 'refs/remotes/origin/wz/p-1/1', commit);
  pushed('HEAD'); p.ok(await p.wz('one', 'check'));
  assert.equal(records(p).length, 1, 'nor is its own push');
  pushed('HEAD~1'); p.ok(await p.wz('one', 'check'));
  assert.equal(records(p).length, 2, 'another commit there was not pushed from here');
  pushed('HEAD'); p.ok(await p.wz('one', 'check'));
  // A second session works on its own branch: the state is worked out again, and the work goes on.
  p.git('checkout', '-q', '-b', 'wz/p-2/1', 'main'); p.ok(await p.wz('two', 'claim', 'p-2')); p.commit({ 'p-2/a.txt': '2\n' });
  p.git('checkout', '-q', 'wz/p-1/1');
  p.ok(await p.wz('one', 'check'));
  assert.deepEqual(records(p).map(r => r.package), ['p-1', 'p-1', 'p-2', 'p-1']);
  p.ok(await p.wz('one', 'check')); assert.equal(records(p).length, 4, 'and then it counts again');
  // Somebody changes a file of p-1 on the target: the next command that writes evidence is refused.
  p.git('checkout', '-q', 'main'); p.commit({ 'p-1/b.txt': 'x' }, 'by hand'); p.git('checkout', '-q', 'wz/p-1/1');
  for (const words of [['check'], ['check', '--final']]) {
    const r = await p.wz('one', ...words);
    assert.deepEqual([r.exitCode, r.errors[0].code, r.data.differences.map(d => d.kind)], [3, 'DIFFERENCE', ['unexplained_commit']], words.join(' '));
  }
  const key = (await p.wz('one', 'state')).data.differences[0].key;
  p.ok(await p.wz('one', 'state', '--answer', key, 'owner'));
  assert.equal((await p.wz('one', 'check')).exitCode, 3);
});

test('T4-29 the package file changed since the claim: only the owner can accept it', async t => {
  const p = await stateProject(t, { packages: ids('p-1') });
  p.git('checkout', '-q', '-b', 'wz/p-1/1'); p.ok(await p.wz('one', 'claim', 'p-1'));
  p.commit({ ...p.packageFiles({ 'p-1': { touches: ['**'] } }), 'p-1/a.txt': '1\n' });
  const r = await p.wz('one', 'check');
  assert.deepEqual([r.exitCode, r.data.differences.map(d => [d.kind, d.owner])], [3, [['package_changed', true]]]);
});

test('T4-29 a new project without history: no question, but it says what it sees', async t => {
  const p = await stateProject(t, { packages: ids('p-1') });
  p.git('branch', 'old'); p.git('checkout', '-q', 'old'); p.commit({ 'old.txt': 'x' }); p.git('checkout', '-q', '-b', 'new', 'main');
  p.commit({ 'p-1/before.txt': 'x' }); p.write({ 'p-1/open.txt': 'x' });
  const r = p.ok(await p.wz('one', 'claim', 'p-1'));
  assert.deepEqual(r.data.differences.map(d => [d.kind, d.concerns]).sort(), [['branch_without_claim', false], ['uncommitted_files', false]]);
  p.ok(await p.wz('one', 'check'));
  assert.deepEqual(p.kinds(await p.wz('one', 'state')), ['branch_without_claim -'], 'what was there before belongs to the package that claims here first');
});

test('T4-29 work on a branch that nobody claimed is one question, and its answer covers all commits', async t => {
  const p = await stateProject(t, { packages: ids('p-1', 'p-2') });
  await p.work('p-1');
  p.git('checkout', '-q', '-b', 'mine'); p.commit({ 'p-2/a.txt': '1' }, 'one'); p.commit({ 'p-2/b.txt': '1' }, 'two');
  const r = await p.wz('two', 'claim', 'p-2');
  assert.deepEqual(r.data.differences.map(d => d.kind), ['branch_without_claim']);
  p.ok(await p.wz('two', 'state', 'p-2', '--answer', r.data.differences[0].key, 'adopt'));
  assert.deepEqual(p.ok(await p.wz('two', 'claim', 'p-2')).data.differences, []);
  p.ok(await p.wz('two', 'check', '--final')); p.ok(await p.wz('two', 'claim', 'p-2', '--release'));
  p.git('checkout', '-q', 'main'); p.git('merge', '-q', '--no-ff', '-m', 'Merge', 'mine');
  const s = await p.wz(null, 'state');
  assert.deepEqual([p.known(s), p.kinds(s)], [{ 'p-1': 'verified', 'p-2': 'verified' }, []]);
});

test('T4-29 what cannot be read is never "no difference"', async t => {
  const p = await stateProject(t, { packages: ids('p-1') }), away = path.join(tempFolder(t), 'away');
  p.git('worktree', 'add', '-q', '-b', 'other', away); p.git('worktree', 'lock', away); fs.renameSync(away, `${away}-moved`);
  p.git('checkout', '-q', '-b', 'wz/p-1/1');
  for (const words of [['claim', 'p-1'], ['state']]) {
    const r = await p.wz('one', ...words);
    assert.deepEqual([r.exitCode, r.errors[0].code], [4, 'SOURCE_UNREADABLE'], words[0]); assert.match(r.errors[0].message, /away/);
  }
  assert.equal(claimed(p, 'p-1'), false);
});

test('T4-29 wz ended by force at any step of a claim: the next one can go on', async t => {
  const p = await stateProject(t, { packages: ids('p-1', 'p-2') });
  p.git('checkout', '-q', '-b', 'wz/p-1/1');
  Object.assign(process.env, { WZ_SESSION: 'one', WZ_AGENT: 'any' });
  // Between the claim and its record, and between the record and the entry about it.
  for (const [part, name] of [['recovery.js', 'write'], ['recovery.js', 'after']]) {
    p.inOtherProcess(`const r = require('./core/${part}'), old = r.write; r.write = (...a) => { ${name === 'after' ? 'old(...a);' : ''} process.exit(0); }; require('./core/resume.js').claimCommand.run({ words: ['p-1'], options: {}, cwd: ${JSON.stringify(p.cwd)} });`);
    assert.equal(claimed(p, 'p-1'), true, name);
    assert.deepEqual((await p.wz('one', 'state')).data.differences.map(d => d.clear), [true], 'the intent without a result is named, and compared with reality');
    p.commit({ 'p-1/a.txt': name });
    p.ok(await p.wz('one', 'check')); assert.equal(records(p).at(-1).package, 'p-1');
    p.ok(await p.wz('one', 'claim', 'p-1', '--release'));
  }
  p.ok(await p.wz('one', 'claim', 'p-1'));
});
