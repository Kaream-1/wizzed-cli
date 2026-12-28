'use strict';
// R4-64: a branch cannot change its own commands, and what a command changes in the project is seen.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { node, INSTALL, project, is } = require('./ready-project.js');

test('T4-64 a branch that changes the command: the old one runs, and the change is protected', async t => {
  const own = { touches: ['p-1/**', 'wizzed.json'] }, p = await project(t, [node(INSTALL)], { packages: { 'p-1': own } });
  const changed = { ...JSON.parse(fs.readFileSync(path.join(p.cwd, 'wizzed.json'), 'utf8')), prepare: [node('require("fs").writeFileSync("new", "")')] };
  p.does({ files: { 'wizzed.json': JSON.stringify(changed) }, message: 'Work\n\nDeviation: stop here' }, { own: true });
  assert.equal(p.ok(await p.run('p-1', '--dry')).data.class, 'protected');
  const first = await p.run();
  is(first, 3, 'PLAN_FAULT');
  p.git('worktree', 'remove', '--force', first.data.worktree);
  const { worktree } = (await p.run()).data;
  assert.deepEqual([fs.existsSync(path.join(worktree, 'lib/count')), fs.existsSync(path.join(worktree, 'new'))], [true, false]);
  assert.equal((await p.did('prepare')).length, 2, 'a new worktree is made ready again');
});

test('T4-64 what a command changes in the project is seen: settings of Git, commits, and files of the commit', async t => {
  const git = words => `require('child_process').execFileSync('git', ${JSON.stringify(words)})`;
  const p = await project(t, [node(git(['config', 'core.hooksPath', 'planted']))], { work: [{ own: true }], packages: { 'p-1': {}, 'p-2': {}, 'p-3': {} } });
  is(await p.run(), 3, 'GIT_SETTINGS_CHANGED', /core\.hookspath/);
  assert.equal(p.agent.seen('session').length, 0);
  assert.equal(p.ok(await p.run()).data.state, 'finished', 'the person saw it, and started again');
  p.target([node(git(['-c', 'user.name=x', '-c', 'user.email=x@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'planted']))]);
  is(await p.run('p-2'), 4, 'PREPARE_FAILED', /1 new commits/);
  p.target([node('require("fs").writeFileSync("README.md", "changed"); require("fs").writeFileSync("stray.txt", "")')]);
  const r = await p.run('p-3');
  is(r, 1, 'OUTSIDE_PACKAGE', /stray\.txt/); // The session committed it, although the warning names it.
  assert.equal(r.warnings.filter(w => w.code === 'PREPARE_CHANGED_FILES').length, 2, JSON.stringify(r.warnings));
  assert.notEqual(fs.readFileSync(path.join(r.data.worktree, 'README.md'), 'utf8'), 'changed');
});
