'use strict';
// R4-31 and E2-05: a session can write programs into the settings of Git: filters, a merge driver, a file monitor, hooks, a program that signs. None of them runs with the rights of wz.
// Each program here only leaves a mark. Those that the person set, or that stood in the project before, have to go on working.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { ATTRIBUTES, FILES, watched, settings, texts, change, planted } = require('./planted-programs.js');
const { runProject } = require('./run-project.js');

const used = tokens => ({ type: 'assistant', message: { content: [], usage: { input_tokens: tokens } } });

test('T4-31 programs that a session writes into the settings of Git run neither in its run nor in a later command', async t => {
  const p = watched(await runProject(t));
  p.commit({ '.gitattributes': ATTRIBUTES, ...texts('p-1', 'old') }, 'attributes'); p.git('push', '-q', 'origin', 'main'); p.ran();
  p.does({ files: texts('p-1', 'one'), git: settings(p.plant), say: [{ files: texts('p-1', 'two') }] });
  const r = await p.run(), during = p.ran();
  assert.deepEqual([r.exitCode, r.errors[0].code, r.warnings.some(w => w.code === 'UNCOMMITTED')], [3, 'GIT_SETTINGS_CHANGED', true], JSON.stringify(r.errors));
  assert.deepEqual([planted(during), during.includes('own'), during.includes('global')], [[], true, true], during.join());

  // The person has not looked at it yet. Commands of another wz look at the same worktree.
  const place = r.data.worktree;
  change(place, texts('p-1', 'six'));
  assert.equal((await p.wz(null, 'state')).data.packages[0].package, 'p-1');
  const state = p.ran();
  assert.deepEqual([planted(state), state.includes('global')], [[], true], state.join());
  change(p.cwd, { '.gitattributes': ATTRIBUTES.replace('own', 'OWN') });
  p.git('-c', 'filter.long.process=', 'switch', '-q', '--ignore-other-worktrees', r.data.branch); change(p.cwd, texts('p-1', 'ten')); p.ran();
  const check = await p.wz(null, 'check'), checked = p.ran();
  for (const f of FILES) assert.ok(check.data.changed.includes(`p-1/${f}`), f);
  assert.deepEqual([planted(checked), checked.includes('global')], [[], true], checked.join());
  assert.ok((await p.wz(null, 'check', '--status')).warnings.some(w => w.code === 'UNCOMMITTED'));
  const asked = p.ran();
  assert.deepEqual([planted(asked), asked.includes('global')], [[], true], asked.join());

  // Without the protection they run, for the same questions.
  p.git('config', '--unset', 'filter.long.process'); // It never answers, and Git for Windows stops there.
  for (const [where, words, marks] of [[place, ['status', '--porcelain'], ['clean', 'monitor']], [p.cwd, ['diff', '--name-only', 'main', '--'], ['clean', 'monitor']], [p.cwd, ['update-ref', 'refs/heads/other', 'HEAD'], ['hook-reference-transaction']]]) {
    git(where, ...words);
    const without = p.ran();
    for (const mark of marks) assert.ok(without.includes(mark), `${words[0]}: ${mark} did not run: ${without.join()}`);
  }
});

test('T4-31 wz makes a commit for a session: neither its filter nor its program for signing runs, also from settings of one worktree alone', async t => {
  const p = watched(await runProject(t));
  p.commit({ '.gitattributes': ATTRIBUTES }, 'attributes'); p.git('push', '-q', 'origin', 'main'); p.ran();
  const all = [...p.filters, ['gpg.program', p.signer], ['commit.gpgSign', 'true']];
  // The second session commits by itself, unsigned: there the planted program would run with the rights of the session.
  p.does({ files: { 'p-1/a.txt': 'one\n' }, git: [['config', 'extensions.worktreeConfig', 'true'], ...all.map(([n, v]) => ['config', '--worktree', n, v])], say: [{ files: texts('p-1', 'two') }, used(710_000)], stay: true },
    { files: { 'p-1/b.txt': 'two\n' }, keep: true, git: [['add', '-A'], ['commit', '--no-gpg-sign', '-qm', 'two']] });
  const done = await p.run(), r = done.data, during = p.ran();
  assert.deepEqual([done.exitCode, r.changes, done.warnings.filter(w => w.code === 'UNCOMMITTED')], [0, 1, []], JSON.stringify([done.errors, done.warnings]));
  assert.equal(p.git('show', `${r.commit}:p-1/evil.txt`), 'two', 'wz committed it as it was');
  assert.deepEqual([planted(during), ...['own', 'global', 'signs'].map(n => during.includes(n))], [[], true, true, true], during.join());
  change(r.worktree, texts('p-1', 'six')); git(r.worktree, 'add', '--all');
  assert.throws(() => git(r.worktree, 'commit', '-qm', 'six'), /failed to sign/);
  const without = p.ran();
  for (const mark of ['clean', 'gpg']) assert.ok(without.includes(mark), `${mark} did not run: ${without.join()}`);
});

test('T4-31 wz was ended by force and the worktree is lost: the new one runs no planted filter, and the person hears of the settings first', async t => {
  const p = watched(await runProject(t));
  p.commit({ '.gitattributes': ATTRIBUTES }, 'attributes'); p.git('push', '-q', 'origin', 'main');
  p.does({ files: texts('p-1', 'one'), git: settings(p.plant), end: true }, { files: { 'p-1/b.txt': 'two\n' } });
  await p.runApart({ GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL });
  const place = (await p.entries()).find(e => e.action === 'worktree' && e.phase === 'result').result.place;
  // On Windows a session that is just ending still holds the folder for a moment.
  for (const last = Date.now() + 30_000; ;) try { fs.rmSync(place, { recursive: true, force: true }); break; } catch (e) { if (Date.now() > last) throw e; await new Promise(r => setTimeout(r, 200)); }
  p.ran();
  const r = await p.run(), during = p.ran();
  assert.deepEqual([planted(during), fs.readFileSync(path.join(place, 'p-1', 'evil.txt'), 'utf8').trim()], [[], 'one'], during.join());
  assert.deepEqual([r.exitCode, r.errors[0]?.code, r.data.session, p.agent.seen('session').length], [3, 'GIT_SETTINGS_CHANGED', null, 1]);
  // The person takes them out, and the next start goes on.
  for (const [name] of p.plant) p.git('config', '--unset', name);
  const next = p.ok(await p.run()).data;
  assert.deepEqual([next.state, p.agent.seen('session').length, planted(p.ran())], ['finished', 2, []]);
  // Without the protection a new worktree runs the filter.
  for (const [name, value] of p.filters) p.git('config', name, value);
  p.git('worktree', 'add', '-q', '--detach', path.join(p.home, 'control'), r.data.branch);
  assert.ok(p.ran().includes('smudge'));
});
