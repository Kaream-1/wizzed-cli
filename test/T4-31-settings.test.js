'use strict';
// R4-31 and E2-05: which settings of Git wz takes back before it looks at the files of a project, and what takes their place. See core/git-settings.js.
const { test } = require('node:test'), assert = require('assert');
const path = require('path');
const { git } = require('./helpers.js');
const { stateProject } = require('./state-project.js');
const { leadingSettings, changedSettings, noted, lastSession, lastKnown, guard, guards } = require('../core/git-settings.js');

const MERGE = 'git merge-file --marker-size=%L %A %O %B';

test('T4-31 what takes the place of a changed program: the one from before the session, then that of the person, then what Git does without it', async t => {
  const p = await stateProject(t), all = path.join(p.home, 'gitconfig'), mine = (name, value) => git(p.home, 'config', '--file', all, name, value), set = list => { for (const [n, v] of Object.entries(list)) p.git('config', n, v); };
  process.env.GIT_CONFIG_GLOBAL = all; // state-project.js puts it back.
  mine('filter.global.clean', 'by the person'); set({ 'filter.own.clean': 'from before' });
  const before = await leadingSettings(p.cwd), { programs } = noted(before);
  assert.deepEqual(before['filter.own.clean'], ['from before']);
  // Nothing changed, or no session ever worked here: nothing is taken back.
  for (const same of [before, programs, undefined]) assert.deepEqual(await guard(p.cwd, same), {});

  set({ 'filter.own.clean': 'changed', 'filter.global.clean': 'planted', 'filter.new.process': 'planted', 'filter.new.required': 'true', 'merge.new.driver': 'planted', 'gpg.program': 'planted', 'gpg.ssh.program': 'planted' });
  const usual = { 'filter.global.clean': 'by the person', 'filter.new.process': '', 'filter.new.required': 'false', 'merge.new.driver': MERGE, 'gpg.program': 'gpg', 'gpg.ssh.program': 'ssh-keygen' };
  assert.deepEqual(await guard(p.cwd, before), { ...usual, 'filter.own.clean': 'from before' });
  // Only a checksum, or nothing at all, is known: then no program of the project is trusted.
  for (const unknown of [programs, null]) assert.deepEqual(await guard(p.cwd, unknown), { ...usual, 'filter.own.clean': '' });
  // Git has two names for the program that signs. The person used the other one.
  mine('gpg.openpgp.program', 'signs for the person');
  assert.equal((await guard(p.cwd, before))['gpg.program'], 'signs for the person');
});

test('T4-31 settings of one worktree alone count there, and the person hears of every setting that leads Git elsewhere', async t => {
  const p = await stateProject(t), place = path.join(p.home, 'second'), before = await leadingSettings(p.cwd);
  p.git('worktree', 'add', '-q', '--detach', place);
  p.git('config', 'extensions.worktreeConfig', 'true'); git(place, 'config', '--worktree', 'filter.evil.clean', 'planted');
  const of = await guards(p.cwd, [p.cwd, place], before);
  assert.deepEqual([of(p.cwd), of(place)], [{}, { 'filter.evil.clean': '' }]);
  const file = path.join(p.home, 'included').replaceAll('\\', '/');
  git(p.home, 'config', '--file', file, 'filter.included.smudge', 'planted'); p.git('config', 'include.path', file);
  assert.deepEqual(await guard(p.cwd, before), { 'filter.included.smudge': '' });
  const leads = { 'hook.evil.command': 'x', 'core.alternateRefsCommand': 'x', 'gc.recentObjectsHook': 'x', 'gpg.format': 'ssh', 'merge.evil.driver': 'x', 'core.sshCommand': 'x' };
  for (const [n, v] of Object.entries(leads)) p.git('config', n, v);
  const changed = changedSettings(before, await leadingSettings(p.cwd));
  for (const n of [...Object.keys(leads), 'include.path', 'filter.included.smudge']) assert.ok(changed.some(c => c.toLowerCase() === n.toLowerCase()), n);
});

test('T4-31 how Git was set before the last session: from the newest note of any session of the project', () => {
  const note = (at, more) => ({ at, action: 'record', key: 'packet@abc', phase: 'note', result: { entries: [], ...more } });
  const journals = [{ claimId: 'a', entries: [note('2026-12-01T10:00:00.000Z', { settings: 's1', programs: 'p1' }), { ...note('2026-12-09T10:00:00.000Z', {}), key: 'change@1' }] }, { claimId: 'b', entries: [note('2026-12-02T10:00:00.000Z', { settings: 's2', programs: 'p2' })] }];
  assert.deepEqual([lastSession(journals).claimId, lastKnown(journals)], ['b', 'p2']);
  assert.equal(lastKnown([]), undefined, 'no session ever');
  // An older wz did not note the programs. Then nothing is known, and nothing is trusted.
  assert.equal(lastKnown([...journals, { claimId: 'c', entries: [note('2026-12-03T10:00:00.000Z', { settings: 's3' })] }]), null);
});
