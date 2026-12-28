'use strict';
// R4-28: `wz state` names every difference between what was reported and what is there, and repairs nothing by itself.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const { tempFolder, filesIn } = require('./helpers.js');
const { stateProject, NAME } = require('./state-project.js');

const content = folder => filesIn(folder).sort().map(f => `${path.relative(folder, f)} ${createHash('sha256').update(fs.readFileSync(f)).digest('hex')}`);
const ids = (...names) => Object.fromEntries(names.map(n => [n, {}]));

test('T4-28 every difference planted once: each is named, with its place and both sources, and nothing changes', async t => {
  const p = await stateProject(t, { packages: ids('p-commit', 'p-evidence', 'p-failed', 'p-old', 'p-out', 'p-gone', 'p-left', 'p-changed', 'p-session', 'p-intent', 'p-journal', 'p-ok') });
  const expected = {}, plant = (kind, name, place) => { expected[`${kind} ${name ?? '-'}`] = place; };
  await p.work('p-ok');
  // Finished without a commit, and without evidence.
  p.handoff('p-commit', 'state: finished\n'); plant('finished_without_commit', 'p-commit', /^main at /);
  await p.work('p-evidence', { names: null, message: 'p-evidence is done' }); plant('finished_without_evidence', 'p-evidence', /^main at /);
  const failed = await p.work('p-failed', { release: false, merge: false });
  const failedAt = p.commit({ 'p-failed/a.txt': 'worse\n' }); await p.prove('p-failed', ['unit'], 'failed'); p.ok(await p.wz('s-p-failed', 'claim', 'p-failed', '--release'));
  plant('finished_without_evidence', 'p-failed', new RegExp(`^${failedAt.slice(0, 12)}$`));
  p.git('checkout', '-q', 'main');
  // Taken out again, and lost.
  const out = await p.work('p-out'); p.git('revert', '--no-edit', out.sha); plant('commit_taken_out', 'p-out', new RegExp(`^${p.git('rev-parse', 'HEAD').slice(0, 12)}$`));
  const gone = await p.work('p-gone', { merge: false }); p.git('checkout', '-q', 'main'); p.git('branch', '-qD', gone.branch); plant('commit_missing', 'p-gone', /^wz\/p-gone\/1$/);
  // Files that somebody left behind.
  const left = await p.work('p-left', { merge: false }); p.git('checkout', '-q', 'main');
  const folder = path.join(tempFolder(t), 'left'); p.git('worktree', 'add', '-q', folder, left.branch); fs.writeFileSync(path.join(folder, 'näw file.txt'), 'x');
  plant('uncommitted_files', 'p-left', /left$/);
  // A worktree and a branch that nobody claimed.
  const strange = path.join(tempFolder(t), 'strange'); p.git('worktree', 'add', '-q', '-b', 'strange', strange); plant('branch_without_claim', null, /strange$/);
  p.git('branch', 'wz/p-ok/other', failed.branch); plant('branch_without_claim', 'p-ok', /^wz\/p-ok\/other$/);
  // Claims: the package file changed, and the session is gone.
  const changed = await p.work('p-changed', { release: false, merge: false }); p.git('checkout', '-q', 'main');
  p.git('worktree', 'add', '-q', path.join(tempFolder(t), 'changed'), changed.branch);
  p.commit(p.packageFiles({ 'p-changed': { approved: false } }), 'Update'); plant('package_changed', 'p-changed', /p-changed\.json on main$/);
  await p.work('p-session', { release: false, merge: false }); p.git('checkout', '-q', 'main'); plant('claim_without_session', 'p-session', /^wz\/p-session\/1$/);
  // A finished package whose file somebody changed after the last check of all. The commit itself is explained by nobody either.
  await p.work('p-old'); const other = p.commit({ 'p-old/a.txt': 'other\n' }, 'by hand');
  plant('evidence_outdated', 'p-old', /^main at /); plant('unexplained_commit', null, new RegExp(`^main at ${other.slice(0, 12)}$`));
  // An action that ended without a result, and a damaged journal.
  p.inOtherProcess(`require('./core/journal.js').append({ project: '${NAME}', claim: { package: 'p-intent', claimId: 'a'.repeat(32) } }, { action: 'push', key: 'somewhere', phase: 'intent' })`);
  plant('open_intent', 'p-intent', /entry 1$/);
  fs.mkdirSync(p.at('state', 'journal', NAME, 'p-journal')); fs.writeFileSync(p.at('state', 'journal', NAME, 'p-journal', `${'b'.repeat(32)}.jsonl`), '{"half":');
  plant('journal_damaged', 'p-journal', /entry 1$/);

  const before = [content(p.home), content(p.cwd)], r = await p.wz(null, 'state');
  // The change of the package file on the target is a commit that no package explains, too.
  assert.deepEqual(p.kinds(r), [...Object.keys(expected), 'unexplained_commit -'].sort());
  for (const d of r.data.differences) {
    const place = expected[`${d.kind} ${d.package ?? '-'}`];
    if (!/Update/.test(d.message)) assert.match(d.place, place, d.kind);
    assert.equal(d.sources.length, 2); assert.ok(d.sources.every(Boolean)); assert.match(d.key, new RegExp(`^${d.kind}-[0-9a-f]{8}$`)); assert.equal(d.answer, null);
    assert.ok(r.text.includes(d.key) && r.text.includes(d.message));
  }
  assert.equal(new Set(r.data.differences.map(d => d.key)).size, r.data.differences.length);
  assert.equal(r.exitCode, 1); assert.ok(r.errors.every(e => e.code === 'DIFFERENCE'));
  assert.equal(p.known(r)['p-ok'], 'verified');
  assert.deepEqual([content(p.home), content(p.cwd)], before, 'nothing was changed');
  assert.deepEqual((await p.wz(null, 'state')).data.differences, r.data.differences, 'the keys stay');

  // The answer is an entry of the journal and nothing else.
  const project = content(p.cwd), key = kind => r.data.differences.find(d => d.kind === kind).key;
  p.ok(await p.wz('agent', 'state', '--answer', key('commit_taken_out'), 'repair'));
  assert.equal((await p.wz('agent', 'state', '--answer', key('package_changed'), 'adopt')).exitCode, 3, 'another session holds this package, and only the owner may decide');
  p.ok(await p.wz('agent', 'state', 'p-ok', '--answer', key('uncommitted_files'), 'set-aside'));
  assert.deepEqual(content(p.cwd), project);
  const after = await p.wz(null, 'state');
  assert.deepEqual(after.data.differences.filter(d => d.answer).map(d => [d.kind, d.answer]).sort(), [['commit_taken_out', 'repair'], ['uncommitted_files', 'set-aside']], 'it stays named, with its answer');
  assert.equal(after.errors.length, r.errors.length - 2);
});

// Windows gives the number of a process that ended to another program, often within seconds.
test('T4-28 what a dead wz left is named also if its process number belongs to another program by now', async t => {
  const p = await stateProject(t, { packages: ids('p-1', 'p-2') }), kinds = async () => p.kinds(await p.wz(null, 'state'));
  const intent = (name, letter, at) => p.inOtherProcess(`Object.defineProperty(process, 'pid', { value: ${process.pid} }); Date.prototype.toISOString = () => '${at}';
    require('./core/journal.js').append({ project: '${NAME}', claim: { package: '${name}', claimId: '${letter}'.repeat(32) } }, { action: 'push', key: 'somewhere', phase: 'intent' })`);
  process.env.WZ_PROCESS = String(process.pid); t.after(() => { delete process.env.WZ_PROCESS; });
  await p.work('p-1', { release: false, merge: false });
  intent('p-2', 'a', new Date().toISOString());
  assert.deepEqual(await kinds(), [], 'this process runs and may still be at work');
  intent('p-2', 'b', '2020-01-01T00:00:00.000Z');
  const file = p.at('state', 'claims', NAME, 'p-1.json'), claim = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...claim, claimedAt: '2020-01-01T00:00:00.000Z' }));
  assert.deepEqual(await kinds(), ['claim_without_session p-1', 'open_intent p-2']);
});

test('T4-28 a clean project stays quiet', async t => {
  const p = await stateProject(t, { packages: ids('p-1', 'p-2', 'p-3') });
  await p.work('p-1');
  p.commit({ 'readme.txt': 'x' }, 'Work'); // Explained in the next step.
  const [d] = (await p.wz(null, 'state')).data.differences;
  assert.deepEqual([d.kind, d.owner], ['unexplained_commit', true]);
  assert.equal((await p.wz('agent', 'state', 'p-1', '--answer', d.key, 'adopt')).errors[0].code, 'OWNER_DECIDES');
  p.ok(await p.wz(null, 'state', 'p-1', '--answer', d.key, 'adopt'));
  // Work in progress, with files that are not committed yet, a second worktree and a merge of the target.
  await p.work('p-2', { release: false, merge: false });
  p.write({ 'p-2/new.txt': 'x' });
  const second = path.join(tempFolder(t), 'second');
  p.git('worktree', 'add', '-q', '-b', 'wz/p-3/1', second, 'main');
  p.ok(await p.wz('s-p-2', 'state', 'p-2'));
  const r = await p.wz('s-p-2', 'state');
  assert.deepEqual(p.kinds(r), ['branch_without_claim -'], 'only the worktree that nobody claimed');
  p.git('worktree', 'remove', second); p.git('branch', '-qD', 'wz/p-3/1');
  assert.deepEqual([(await p.wz('s-p-2', 'state')).exitCode, p.kinds(await p.wz('s-p-2', 'state'))], [0, []]);
});

const shownIn = p => async id => { const r = await p.wz(null, 'state'), x = r.data.packages.find(q => q.package === id); return [x.known, x.at.ref, p.kinds(r)]; };

// Real sessions of the continuity suite met this: the wrong piece was on the target branch, they repaired and proved it, and wz called the new proof outdated.
test('T4-28 a repair that is proven on its branch counts there, although the wrong work is on the target branch', async t => {
  const p = await stateProject(t, { packages: ids('p-1') }), shown = shownIn(p);
  await p.work('p-1', { names: null, release: false, merge: false }); await p.prove('p-1', ['unit'], 'failed'); p.ok(await p.wz('s-p-1', 'claim', 'p-1', '--release'));
  p.git('checkout', '-q', 'main'); p.git('merge', '-q', '--no-ff', '-m', 'Merge p-1', 'wz/p-1/1'); p.handoff('p-1', 'state: finished\n');
  const [known, ref, [kind]] = await shown('p-1'); assert.deepEqual([known, ref, kind], ['contradicted', 'main', 'finished_without_evidence p-1']);
  p.git('checkout', '-q', '-b', 'repair');
  p.ok(await p.wz('new', 'state', '--answer', (await p.wz(null, 'state')).data.differences[0].key, 'repair'));
  p.ok(await p.wz('new', 'claim', 'p-1')); p.commit({ 'p-1/a.txt': 'right\n' }, 'Repair p-1'); await p.prove('p-1'); p.ok(await p.wz('new', 'claim', 'p-1', '--release'));
  assert.deepEqual(await shown('p-1'), ['verified', 'repair', []]);
  // From the target branch it is the same: the work is there, and only waits.
  p.git('checkout', '-q', 'main'); assert.deepEqual(await shown('p-1'), ['verified', 'repair', []]);
  // Somebody changes the same file on the target branch: the repair no longer shows how it is there.
  const other = p.commit({ 'p-1/a.txt': 'other\n' }, 'by hand'); assert.deepEqual((await shown('p-1')).slice(0, 2), ['out_of_date', 'main']);
  p.git('reset', '-q', '--hard', `${other}~1`); p.git('merge', '-q', '--no-ff', '-m', 'Merge the repair', 'repair');
  assert.deepEqual(await shown('p-1'), ['verified', 'main', []]);
});

// Its own branch still holds the proof, but it is no repair: the target branch knows more of these files than the branch does.
for (const [how, bring] of [['as one commit', (p, b) => { p.git('merge', '-q', '--squash', b); p.git('commit', '-qm', 'Second piece'); }], ['moved', (p, b) => p.git('cherry-pick', b)]]) test(`T4-28 work that arrived ${how} and was broken on the target branch later is out of date there`, async t => {
  const p = await stateProject(t, { packages: ids('p-1') }), shown = shownIn(p), { branch } = await p.work('p-1', { merge: false });
  p.git('checkout', '-q', 'main'); p.commit({ 'other.txt': 'x' }, 'Something else'); bring(p, branch);
  assert.deepEqual((await shown('p-1')).slice(0, 2), ['verified', 'main']);
  p.commit({ 'p-1/a.txt': 'broken\n' }, 'by hand'); assert.deepEqual((await shown('p-1')).slice(0, 2), ['out_of_date', 'main']);
});

test('T4-28 answers: wrong use and unknown keys', async t => {
  const p = await stateProject(t, { packages: ids('p-1') });
  for (const words of [['--answer', 'x-1', 'yes'], ['--answer', 'x-1'], ['a', 'b'], ['--verify', '--answer', 'x-1', 'adopt'], ['P-1']]) assert.equal((await p.wz(null, 'state', ...words)).errors[0].code, 'WRONG_USE', words.join(' '));
  assert.equal((await p.wz(null, 'state', '--answer', 'x-1', 'adopt')).errors[0].code, 'UNKNOWN_KEY');
  assert.equal((await p.wz(null, 'state', 'p-9')).errors[0].code, 'UNKNOWN_PACKAGE');
  assert.equal(fs.existsSync(p.at()), false);
});
