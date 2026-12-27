'use strict';
// E2-05: sessions have no push right. `wz` collects their commits and pushes them.
const { test } = require('node:test'), assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const { git, tempFolder } = require('./helpers.js');
const { runProject } = require('./run-project.js');

test('TE2-05 a session cannot push, whatever way it tries; wz pushes its branch and nothing else', async t => {
  const p = await runProject(t), other = path.join(tempFolder(t), 'other.git'), to = 'HEAD:refs/heads/stolen', { bare } = p;
  git(p.home, 'init', '-q', '--bare', '--template=', other);
  const tries = [['push', 'origin', to], ['push', bare, to], ['push', pathToFileURL(bare).href, to], ['-c', `remote.origin.pushurl=${bare}`, 'push', 'origin', to], ['-C', p.cwd, 'push', bare, to],
    ['-c', `remote.mine.url=${bare}`, 'push', 'mine', to]];
  p.does({ files: { 'p-1/a.txt': 'one\n' }, git: [...tries, ['fetch', 'origin'], ['-c', `safe.directory=*`, '-C', other, 'rev-parse', '--git-dir']] });
  const r = p.ok(await p.run()).data, said = p.said();
  for (const s of said.slice(0, tries.length)) assert.notEqual(s.exitCode, 0, s.words.join(' '));
  assert.deepEqual(said.slice(tries.length).map(s => s.exitCode), [0, 0], 'fetching works');
  assert.deepEqual([r.push.state, p.remoteBranches(), p.remoteHead(r.branch)], ['pushed', [r.branch], r.commit]);
  // The second wall: the commands are refused by the agent itself. And nothing of this stays in the project.
  const { deny } = p.agent.seen('session')[0].settings.permissions;
  for (const rule of ['Bash(git push *)', 'Bash(gh *)', 'Bash(wz run *)', 'Bash(wz claim *)']) assert.ok(deny.includes(rule), rule);
  assert.equal(p.git('config', '--local', '--get', 'remote.origin.url'), bare);
  assert.throws(() => p.git('config', '--local', '--get-regexp', 'push'));
});

test('TE2-05 what a session changes to lead the push elsewhere stops it, and the person decides', async t => {
  const p = await runProject(t), elsewhere = path.join(tempFolder(t), 'elsewhere.git');
  git(p.home, 'init', '-q', '--bare', '--template=', elsewhere);
  p.does({ files: { 'p-1/a.txt': 'one\n' }, git: [['config', 'remote.origin.pushurl', elsewhere]] });
  const r = await p.run();
  assert.deepEqual([r.exitCode, r.errors[0].code, r.data.push, p.remoteBranches()], [3, 'GIT_SETTINGS_CHANGED', null, []]);
  assert.match(r.errors[0].message, /remote\.origin\.pushurl/);
  assert.equal(git(elsewhere, 'for-each-ref'), '');
  // The person takes it back. The next run needs no session, and says before the start why the last one stopped.
  p.git('config', '--unset', 'remote.origin.pushurl');
  const next = p.ok(await p.run()).data;
  assert.deepEqual([next.session, next.push.state, next.state, p.remoteHead(next.branch)], [null, 'pushed', 'finished', next.commit]);
  assert.match(p.asked.join('\n'), /Last run: stopped: .*remote\.origin\.pushurl/);
});

test('TE2-05 a session that rewrites old commits or leaves its branch: nothing is pushed', async t => {
  const p = await runProject(t, { packages: { 'p-1': {}, 'p-2': {} } });
  p.does({ files: { 'p-1/a.txt': 'one\n' }, git: [['commit', '--amend', '-qm', 'Other'], ['reset', '-q', '--hard', 'HEAD~2']] });
  const old = await p.run();
  assert.deepEqual([old.exitCode, old.errors[0].code], [3, 'HISTORY_CHANGED']);
  p.does({ files: { 'p-2/a.txt': 'one\n' }, git: [['switch', '-qc', 'mine']] });
  const left = await p.run('p-2');
  assert.deepEqual([left.exitCode, left.errors[0].code, p.remoteBranches()], [3, 'BRANCH_LEFT', []]);
});
