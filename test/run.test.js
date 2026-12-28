'use strict';
// Spec 02, sections 1, 6 and 9: who may start a run, what stops it, and what becomes of the package then. Also AR-02: no path outside it.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git, filesIn, tempFolder } = require('./helpers.js');
const { runProject } = require('./run-project.js');
const terminal = require('../core/terminal.js');
const journal = require('../core/journal.js');
const { SECRET } = require('./fake-scanner.js');

const is = (r, exitCode, code, message = /./) => { assert.deepEqual([r.exitCode, r.errors[0]?.code], [exitCode, code], JSON.stringify(r.errors)); assert.match(r.errors[0].message, message); };

test('run: only a person at the terminal starts it, and "no" changes nothing', async t => {
  const { required } = terminal, p = await runProject(t), before = () => [filesIn(p.home).length, p.git('for-each-ref'), p.git('worktree', 'list')];
  Object.assign(terminal, { required });
  is(await p.run(), 3, 'NO_PERSON', /Nobody sits/); // The tests have no terminal.
  is(await p.wz('one', 'run', 'p-1', '--watch'), 3, 'NO_PERSON', /cannot start another one/);
  for (const words of [['p-1'], ['p-1', '--watch', '--dry'], ['P 1', '--dry']]) is(await p.wz(null, 'run', ...words), 2, 'WRONG_USE');
  const all = before();
  terminal.required = () => {}; p.person.says = false;
  is(await p.run(), 3, 'NOT_AGREED');
  assert.deepEqual(before(), all);
  assert.match(p.asked[0], /Package: {2}p-1[\s\S]*new, from [0-9a-f]{12}[\s\S]*Usage: {4}\S+ 10 %/);
  // The question at the real terminal.
  const no = JSON.parse((await p.runApart({ TEST_SAYS: 'later' })).stdout);
  is(no, 3, 'NOT_AGREED');
});

test('run: packages that cannot be built now', async t => {
  const p = await runProject(t, { packages: { 'p-1': {}, 'p-wait': { waitsFor: 'the yes of the owner' }, 'p-need': { needs: ['p-1'] } } }), dry = name => p.run(name, '--dry');
  is(await dry('p-0'), 4, 'NO_PACKAGE_FILE'); is(await dry('p-wait'), 3, 'WAITS', /the yes of the owner/);
  assert.deepEqual(p.ok(await dry('p-need')).data.needs, ['p-1']);
  is(await p.run('p-need'), 3, 'NEED_NOT_VERIFIED');
  await p.work('p-1', { release: false, merge: false }); p.git('checkout', '-q', 'main');
  is(await dry('p-1'), 3, 'HELD', /s-p-1/);
  p.ok(await p.wz('s-p-1', 'claim', 'p-1', '--release'));
  is(await dry('p-1'), 3, 'FINISHED', /every criterion is proven/);
  // Work of somebody else on a branch that is open in the folder of the owner.
  p.git('checkout', '-q', '-b', 'wz/p-need/1', 'wz/p-1/1'); p.ok(await p.wz('s', 'claim', 'p-need')); p.commit({ 'p-need/a.txt': 'x' }); p.ok(await p.wz('s', 'claim', 'p-need', '--release'));
  is(await dry('p-need'), 3, 'BRANCH_OPEN');
});

test('run: AR-02: a path outside the package, and a session without a change, stop the package. Nothing is pushed', async t => {
  const p = await runProject(t, { work: [{}, { files: { 'p-1/a.txt': 'one\n', 'other/b.txt': 'two\n' } }, { files: { 'other/b.txt': null } }] });
  const none = await p.run();
  is(none, 1, 'NO_CHANGE');
  const out = await p.run();
  is(out, 1, 'OUTSIDE_PACKAGE', /other\/b\.txt/);
  assert.deepEqual([out.data.push, out.data.check, p.remoteBranches()], [null, null, []]);
  assert.match(p.handoffOf(), /^- Outside the package: other\/b\.txt$/m);
  const done = p.ok(await p.run()).data;
  assert.match(p.agent.seen('session')[2].input, /## Contradictions\n- Changed, but not part of the package\. Take it back: other\/b\.txt/);
  assert.equal(done.state, 'finished');
});

test('run: a session cannot change what it has to prove, also if its package may change every file', async t => {
  const p = await runProject(t, { packages: { 'p-1': { touches: ['**'] } } }), files = more => p.packageFiles({ 'p-1': { touches: ['**'], ...more } });
  p.does({ files: { 'p-1/a.txt': 'one\n', ...files({ acceptance: [{ id: 'a1', statement: 'works a little', proof: 'check:more' }] }) } }, { files: files({}) });
  const r = await p.run();
  is(r, 1, 'OUTSIDE_PACKAGE', /\.wizzed\/packages\/p-1\.json/);
  assert.deepEqual([r.data.push, r.data.check], [null, null]);
  assert.equal(p.ok(await p.run()).data.state, 'finished');
  assert.match(p.agent.seen('session')[1].input, /a1: works \(proof: check:unit\)[\s\S]*Take it back: \.wizzed\/packages\/p-1\.json/);
});

test('run: a failed final check is repaired in the same run, with its failure; a finished package starts no other', async t => {
  const p = await runProject(t, { packages: { 'p-1': { touches: ['**'] } }, work: [{ files: { 'broken-1': 'x' } }, { files: { 'broken-1': null, 'p-1/a.txt': 'one\n' } }] });
  const done = p.ok(await p.run()).data;
  assert.deepEqual([done.state, done.push.state, done.review.review.verdict], ['finished', 'pushed', 'pass']);
  assert.match(p.agent.seen('session')[1].input, /## Last failure\n- In a clean copy failed: unit [\s\S]*The run before this one stopped: The final check[\s\S]*Output of unit: /);
  is(await p.run(), 3, 'FINISHED');
  assert.equal(p.agent.seen('session').length, 2);
});

test('run: a secret stays on this device, and wz never overwrites a branch of somebody else', async t => {
  const p = await runProject(t, { packages: { 'p-1': {}, 'p-2': {} }, work: [{ files: { 'p-1/a.txt': `key = ${SECRET}\n` } }] });
  const kept = await p.run();
  is(kept, 1, 'PUSH_KEPT');
  assert.deepEqual([kept.data.push.state, kept.data.next, p.remoteBranches()], ['kept', 'session', []]);
  assert.ok(!p.handoffOf().includes(SECRET));
  // Somebody else wrote to the branch in the remote repository after the first push.
  p.does({ files: { 'p-2/a.txt': 'one\n' }, message: 'Work\n\nDeviation: stop here' });
  const first = await p.run('p-2'), { branch } = first.data;
  const theirs = path.join(tempFolder(t), 'theirs'); git(p.home, 'clone', '-q', p.bare, theirs);
  git(theirs, 'checkout', '-q', '-b', branch); fs.writeFileSync(path.join(theirs, 'x'), 'x'); git(theirs, 'add', '-A'); git(theirs, 'commit', '-qm', 'theirs'); git(theirs, 'push', '-q', 'origin', branch);
  const head = p.remoteHead(branch);
  p.be({}); p.does({ files: { 'p-2/b.txt': 'two\n' } });
  const foreign = await p.run('p-2');
  is(foreign, 3, 'PUSH_FOREIGN');
  assert.deepEqual([foreign.data.next, p.remoteHead(branch)], ['check', head]);
});

test('run: without a remote repository the commits stay here; a lost claim writes nothing more', async t => {
  const p = await runProject(t, { remote: false, packages: { 'p-1': {}, 'p-2': {} } }), r = p.ok(await p.run());
  assert.deepEqual([r.data.push.state, r.data.state, r.warnings.map(w => w.code).includes('NO_REMOTE')], ['no_remote', 'finished', true]);
  p.does({ files: { 'p-2/a.txt': 'one\n' } });
  // Somebody removes the claim while the session works.
  const claim = p.at('state', 'claims', 'example-tool', 'p-2.json'), timer = setInterval(() => { if (p.agent.seen('session').length === 2) fs.rmSync(claim, { force: true }); }, 5);
  t.after(() => clearInterval(timer));
  const lost = await p.run('p-2');
  is(lost, 3, 'CLAIM_LOST');
  assert.deepEqual([lost.data.handoff, lost.data.check, fs.existsSync(lost.data.worktree)], [null, null, true]);
  assert.deepEqual((await journal.readAll('example-tool')).flatMap(j => j.entries).filter(e => e.action === 'stop').map(e => [e.package, e.key]), [['p-2', 'CLAIM_LOST']], 'why it ended is recorded (R4-10)');
});
