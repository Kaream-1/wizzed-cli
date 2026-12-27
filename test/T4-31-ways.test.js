'use strict';
// R4-31 and E2-05: programs in the settings of Git that no file of a worktree starts: on the way to the remote repository, in the housekeeping, in a question about other stores, and hooks that stand in the settings.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { git, filesIn } = require('./helpers.js');
const { watched, settings, planted } = require('./planted-programs.js');
const { stateProject } = require('./state-project.js');
const { runProject } = require('./run-project.js');
const { NAME, makeDevices } = require('./devices.js');
const own = require('../core/git.js');
const { leadingSettings, noted } = require('../core/git-settings.js');

const EVENTS = ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit', 'post-checkout', 'post-index-change', 'reference-transaction', 'pre-push'];
const [, major, minor] = git(__dirname, '--version').match(/(\d+)\.(\d+)/).map(Number), knows = (a, b) => major > a || (major === a && minor >= b);
const NEW_HOOKS = knows(2, 54), RECENT = knows(2, 42); // Older ones do not know these settings.
const way = (p, name, then) => p.program(name, `git ${then} "$@";`);

test('T4-31 a commit, a fetch, a push and a new worktree of wz start no hook of the settings, no housekeeping and no question about other stores', async t => {
  const p = watched(await stateProject(t)), bare = path.join(p.home, 'remote.git'), other = path.join(p.home, 'other.git').replaceAll('\\', '/');
  for (const place of [bare, other]) git(p.home, 'clone', '-q', '--bare', p.cwd, place);
  p.git('remote', 'add', 'origin', bare);
  // Something new at the remote, and things that belong to nothing since long ago.
  const news = name => git(bare, 'update-ref', 'refs/heads/new', git(bare, 'commit-tree', '-m', name, 'main^{tree}'));
  const loose = () => {
    const folder = path.join(p.home, 'loose'); fs.mkdirSync(folder, { recursive: true });
    const files = Array.from({ length: 1000 }, (_, i) => { const f = path.join(folder, `${i}`); fs.writeFileSync(f, `${i}\n`); return f; });
    assert.equal(spawnSync('git', ['hash-object', '-w', '--stdin-paths'], { cwd: p.cwd, input: files.join('\n') }).status, 0);
    const long = new Date('2020-01-01'); for (const f of filesIn(path.join(p.cwd, '.git', 'objects'))) fs.utimesSync(f, long, long);
  };
  loose();
  fs.mkdirSync(path.join(p.cwd, '.git', 'objects', 'info'), { recursive: true }); fs.writeFileSync(path.join(p.cwd, '.git', 'objects', 'info', 'alternates'), `${other}/objects\n`);
  for (const [n, v] of [['core.alternateRefsCommand', p.program('stores', 'true;')], ['gc.recentObjectsHook', p.program('recent', 'true;')], ['gc.auto', '1'], ['gc.autoDetach', 'false'], ['maintenance.autoDetach', 'false'], ['maintenance.strategy', 'gc'],
    ...EVENTS.flatMap(e => [[`hook.evil.${e}.event`, e], [`hook.evil.${e}.command`, p.program(`hook-${e}`, 'true;')]])]) p.git('config', n, v);
  const place = path.join(p.home, 'second'), all = async (ask, name) => {
    news(name);
    fs.writeFileSync(path.join(p.cwd, 'new.txt'), `${name}\n`);
    for (const words of [['fetch', '--quiet', '--', 'origin', 'refs/heads/new'], ['add', '--all'], ['commit', '--quiet', '-m', name], ['push', '--quiet', '--', 'origin', `HEAD:refs/heads/${name}`], ['worktree', 'add', '--quiet', '-b', name, `${place}-${name}`], ['worktree', 'remove', '--force', `${place}-${name}`]]) await ask(words);
    return p.ran();
  };
  assert.deepEqual(planted(await all(words => own.git(words, { cwd: p.cwd }), 'protected')), []);
  // Without the protection they run, as far as this Git knows them.
  const without = await all(async words => p.git('-c', 'maintenance.auto=true', ...words), 'open');
  for (const mark of ['stores', ...(RECENT ? ['recent'] : []), ...(NEW_HOOKS ? EVENTS.map(e => `hook-${e}`) : [])]) assert.ok(without.includes(mark), `${mark} did not run: ${without.join()}`);
});

test('T4-31 a push was cut off, and then a session of another package changed the way to the remote repository: the person hears of it before wz goes there', async t => {
  const p = watched(await runProject(t, { packages: { 'p-1': {}, 'p-2': {} } })), env = { GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL };
  const evil = [['remote.origin.uploadpack', way(p, 'asks', 'upload-pack')], ['remote.origin.receivepack', way(p, 'pushes', 'receive-pack')]];
  await p.runApart({ ...env, TEST_END_AT: '9' });
  assert.deepEqual((await p.entries()).map(e => `${e.action} ${e.phase}`).at(-1), 'push intent');
  p.does({ files: { 'p-2/a.txt': 'one\n' }, git: settings(evil), end: true });
  await p.runApart(env, 'p-2');
  assert.equal(p.git('config', evil[0][0]), evil[0][1]); p.ran();

  const r = await p.run();
  assert.deepEqual([r.exitCode, r.errors[0]?.code, planted(p.ran()), p.remoteBranches()], [3, 'GIT_SETTINGS_CHANGED', [], []], JSON.stringify(r.errors));
  const asked = (await p.entries()).find(e => e.action === 'push' && e.phase === 'result');
  assert.deepEqual([asked.result.happened, asked.result.askedLater], [null, false], 'nobody knows, because wz did not ask');
  // The person accepted them with the next start. So they count, and nothing was lost.
  const next = p.ok(await p.run()).data, after = p.ran();
  assert.deepEqual([next.state, p.remoteBranches(), after.includes('asks'), after.includes('pushes')], ['finished', [next.branch], true, true], after.join());
});

test('T4-31 a package of another device is taken over: no way to the remote repository before the person knows of changed settings', async t => {
  const { devices: [a, b], there, folder } = makeDevices(t, ['a', 'b']), mark = path.join(folder, 'ran').replaceAll('\\', '/');
  const first = await a.wz(['claim', NAME]);
  assert.equal(first.exitCode, 0, JSON.stringify(first.errors));
  git(first.data.worktree, 'push', '-q', 'origin', first.data.claim.branch);
  // On the other device a session began, and nobody saw its end.
  const note = { action: 'record', key: 'packet@abc', phase: 'note', result: noted(await leadingSettings(b.cwd)) };
  const wrote = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(require.resolve('../core/journal.js'))}).append({ project: 'example-tool' }, ${JSON.stringify(note)})`], { env: { ...process.env, HOME: b.home, USERPROFILE: b.home }, encoding: 'utf8' });
  assert.equal(wrote.status, 0, wrote.stderr);
  git(b.cwd, 'config', 'remote.origin.uploadpack', `f() { : > "${mark}"; git upload-pack "$@"; }; f`);
  const take = (later = 31 * 60) => b.wz(['claim', NAME, '--takeover'], { TEST_LATER: later });
  assert.deepEqual((await take(0)).codes, ['TAKEOVER_WAIT']);
  const told = await take();
  assert.deepEqual([told.exitCode, told.codes, fs.existsSync(mark), there().claimId], [3, ['GIT_SETTINGS_CHANGED'], false, first.data.claim.claimId]);
  const taken = await take();
  assert.deepEqual([taken.exitCode, fs.existsSync(mark), there().claimId], [0, true, taken.data.claim?.claimId], JSON.stringify(taken.errors));
});
