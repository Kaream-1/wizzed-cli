'use strict';
// R1-06: wz reads the profile from the target branch.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder, startWz, git } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');
const sample = require('./sample-profile.js');

const write = (cwd, change) => { const p = sample(); change(p); fs.writeFileSync(path.join(cwd, 'wizzed.json'), JSON.stringify(p)); };
const show = async (cwd, home, ...more) => { const r = await startWz(['profile', ...more, '--json'], { cwd, home }); return { exitCode: r.exitCode, ...JSON.parse(r.stdout) }; };
const start = t => ({ home: tempFolder(t), cwd: makeProject(tempFolder(t)) });
const code = r => r.errors[0]?.code;

// Each has its own project, so they run side by side.
describe('T1-06', { concurrency: true }, () => {
test('T1-06 a limit relaxed on a package branch does not count, committed or not', async t => {
  const { home, cwd } = start(t), limit = async () => (await show(cwd, home)).data.profile.limits.failedAttempts;
  assert.equal(await limit(), 2);
  write(cwd, p => { p.limits.failedAttempts = 99; });
  assert.equal(await limit(), 2);
  git(cwd, 'commit', '-qam', 'relax');
  assert.equal(await limit(), 2);
  fs.rmSync(path.join(cwd, 'wizzed.json'));
  assert.equal(await limit(), 2);
  git(cwd, 'checkout', '-qf', 'main'); git(cwd, 'merge', '-q', 'wz/täst');
  assert.equal(await limit(), 99, 'after the merge it counts');
});

test('T1-06 the remote default branch counts, not a local branch of the same name', async t => {
  const { home, cwd } = start(t), clone = path.join(tempFolder(t), 'clone');
  git(cwd, 'checkout', '-q', 'main');
  git(home, 'clone', '-q', cwd, clone);
  write(clone, p => { p.limits.failedAttempts = 99; });
  git(clone, 'commit', '-qam', 'relax on the local main');
  const r = await show(clone, home);
  assert.equal(r.data.profile.limits.failedAttempts, 2);
  assert.deepEqual([r.data.target.branch, r.data.target.ref], ['main', 'refs/remotes/origin/main']);
  assert.equal(r.data.target.commit, git(cwd, 'rev-parse', 'main'));

  git(clone, 'remote', 'set-head', 'origin', '--delete');
  const unknown = await show(clone, home);
  assert.equal(unknown.exitCode, 2); assert.equal(code(unknown), 'NO_TARGET', 'wz does not guess');
  git(clone, 'config', 'wizzed.targetBranch', 'main');
  assert.equal((await show(clone, home)).data.target.ref, 'refs/remotes/origin/main');
});

test('T1-06 the setting of the device chooses another branch, and the profile there must agree', async t => {
  const { home, cwd } = start(t);
  git(cwd, 'config', 'wizzed.targetBranch', 'wz/täst');
  assert.equal(code(await show(cwd, home)), 'TARGET_DIFFERS');
  write(cwd, p => { p.targetBranch = 'wz/täst'; });
  git(cwd, 'commit', '-qam', 'other target');
  assert.equal((await show(cwd, home)).data.target.branch, 'wz/täst');
  git(cwd, 'config', 'wizzed.targetBranch', 'gone');
  assert.equal(code(await show(cwd, home)), 'NO_TARGET');
});

test('T1-06 --check reads the file in the worktree as well, and says which one counts', async t => {
  const { home, cwd } = start(t), codes = r => r.warnings.map(w => w.code);
  assert.deepEqual(codes(await show(cwd, home, '--check')), ['UNKNOWN_FACTS', 'NO_PROOF', 'NO_DOCUMENT']);
  write(cwd, p => { p.priority = 51; });
  assert.deepEqual(codes(await show(cwd, home, '--check')), ['UNKNOWN_FACTS', 'PROFILE_DIFFERS', 'NO_PROOF', 'NO_DOCUMENT']);
  write(cwd, p => { p.priority = 'high'; });
  const r = await show(cwd, home, '--check');
  assert.equal(r.exitCode, 2); assert.match(r.errors[0].message, /^wizzed\.json in the worktree: priority: must be integer/);
  assert.equal((await show(cwd, home)).exitCode, 0);
});

test('T1-06 a new profile counts only after its merge, but --check already names its faults', async t => {
  const { home, cwd } = start(t);
  git(cwd, 'checkout', '-q', 'main'); git(cwd, 'rm', '-q', 'wizzed.json'); git(cwd, 'commit', '-qm', 'no profile');
  assert.equal(code(await show(cwd, home, '--check')), 'NO_PROFILE');
  write(cwd, () => {});
  const r = await show(cwd, home, '--check');
  assert.equal(code(r), 'NO_PROFILE'); assert.match(r.errors[0].hint, /counts as soon as it is merged into main/);
  write(cwd, p => { delete p.facts; });
  assert.equal(code(await show(cwd, home, '--check')), 'INVALID_FILE');
});
});
