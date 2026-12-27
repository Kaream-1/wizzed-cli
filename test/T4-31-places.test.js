'use strict';
// R4-31 and E2-05: programs in the settings of Git do not run either where wz works in a clean copy, meets a repository inside another, lets Git do a merge again, or asks about signed commits.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { ATTRIBUTES, FILES, watched, texts, change, planted } = require('./planted-programs.js');
const { stateProject, NAME } = require('./state-project.js');
const { git: ask } = require('../core/git.js');
const { load } = require('../core/profile.js');
const { rebuild } = require('../core/state.js');
const { changes } = require('../core/check.js');
const { readClaim } = require('../core/claim.js');
const { cleanCopy, atCommit } = require('../core/copy.js');
const branches = require('../core/branch.js');
const checkpoints = require('../core/checkpoint.js');
const history = require('../core/history.js');
const journal = require('../core/journal.js');

test('T4-31 a check that writes programs into its clean copy leads wz to none of them', async t => {
  const p = watched(await stateProject(t));
  p.commit({ '.gitattributes': ATTRIBUTES, ...texts('app', 'one') }, 'one'); const first = p.git('rev-parse', 'HEAD');
  p.commit(texts('app', 'two'), 'two');
  const copy = await cleanCopy(p.cwd, p.git('rev-parse', 'HEAD')), ruin = () => change(copy.root, texts('app', 'bad'));
  t.after(() => copy.remove());
  for (const [name, value] of p.plant) git(copy.root, 'config', name, value);
  p.ran(); ruin();
  assert.deepEqual((await copy.restore()).sort(), FILES.map(f => `app/${f}`).sort());
  const evil = () => fs.readFileSync(path.join(copy.root, 'app', 'evil.txt'), 'utf8').trim();
  assert.deepEqual([evil(), await atCommit(copy.root, copy.commit, first, evil), evil()], ['two', 'one', 'two']);
  const during = p.ran();
  assert.deepEqual([planted(during), during.includes('global')], [[], true], during.join());
  ruin(); git(copy.root, 'config', '--unset', 'filter.long.process'); git(copy.root, 'status', '--porcelain'); git(copy.root, 'reset', '-q', '--hard');
  const without = p.ran();
  for (const mark of ['clean', 'smudge', 'monitor']) assert.ok(without.includes(mark), `${mark} did not run: ${without.join()}`);
});

test('T4-31 a repository inside the worktree has settings of its own: wz sees what is open there, and runs nothing of it', async t => {
  const p = watched(await stateProject(t, { packages: { 'p-1': {} } }));
  p.git('checkout', '-q', '-b', 'wz/p-1/1'); p.ok(await p.wz('s', 'claim', 'p-1')); p.git('checkout', '-q', 'main');
  const claim = readClaim(NAME, 'p-1'), place = await branches.prepare(p.cwd, claim, p.git('rev-parse', 'main')), name = 'p-1/inner', inner = path.join(place, name);
  const at = { root: p.cwd, ...await load(p.cwd) }, open = async () => (await rebuild({ ...at, commit: at.target.commit, branch: null })).worktrees.find(w => w.branch === claim.branch).files;
  change(inner, { '.gitattributes': 'evil.txt filter=evil\n', 'evil.txt': 'one\n' });
  git(inner, 'init', '-q', '-b', 'main', '--template='); git(inner, 'add', '-A'); git(inner, 'commit', '-qm', 'one');
  change(place, { '.gitmodules': `[submodule "inner"]\n\tpath = ${name}\n\turl = ./${name}\n\tignore = none\n` });
  git(place, '-c', 'advice.addEmbeddedRepo=false', 'add', '-A');
  git(place, 'commit', '-qm', 'With a repository inside');
  assert.deepEqual(await open(), []);
  // A session began here, and the settings are no longer as they were before it.
  await journal.append({ project: NAME, claim }, { action: 'record', key: `packet@${claim.commit}`, phase: 'note', commit: claim.commit, result: { entries: [], settings: 'other', programs: 'other' } });
  for (const [n, value] of p.plant) git(inner, 'config', n, value);
  for (const [n, value] of [['submodule.recurse', 'true'], ['submodule.inner.active', 'true']]) p.git('config', n, value);
  p.ran(); change(inner, { 'evil.txt': 'two\n' });
  // An unprotected Git goes in there by itself.
  git(place, '-c', 'filter.long.process=', 'status', '--porcelain');
  assert.ok(p.ran().includes('clean'));
  assert.deepEqual([await open(), p.ran()], [[name], []]);
  assert.deepEqual([(await changes(place, at.target, null, null)).paths.includes(name), p.ran()], [true, []]);
  // A checkpoint keeps the commit that is there, and not what is open inside.
  const none = await checkpoints.save({ root: p.cwd, claim, place, settings: {} });
  assert.deepEqual([none.whole, none.commit, p.ran()], [true, null, []]);
  git(inner, '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'filter.evil.clean=', 'commit', '-qam', 'two'); const head = git(inner, 'rev-parse', 'HEAD');
  p.ran(); change(inner, { 'evil.txt': 'six\n' }); change(place, { 'p-1/new.txt': 'new\n' });
  const saved = await checkpoints.save({ root: p.cwd, claim, place, settings: {} });
  assert.deepEqual([saved.whole, p.git('rev-parse', `${saved.commit}:p-1/inner`), p.git('show', `${saved.commit}:p-1/new.txt`), p.ran()], [true, head, 'new', []]);
  // Files that come back stop at its border. An unprotected Git goes on inside.
  const text = () => fs.readFileSync(path.join(inner, 'evil.txt'), 'utf8').trim();
  git(inner, 'config', '--unset', 'filter.long.process'); p.ran();
  await checkpoints.restore(place, { commit: git(place, 'rev-parse', 'HEAD') }, {});
  assert.deepEqual([text(), p.ran()], ['six', []]);
  git(place, 'read-tree', '--reset', '-u', saved.commit);
  const without = p.ran();
  assert.deepEqual([text(), without.includes('smudge')], ['two', true], without.join());
});

test('T4-31 a merge that Git does again for wz: a driver from before the session decides, a planted one does not', async t => {
  const p = watched(await stateProject(t)), file = text => ({ 'app/merged.txt': text });
  p.commit({ '.gitattributes': ATTRIBUTES, ...file('one\n') }, 'one');
  p.git('checkout', '-q', '-b', 'side'); p.commit(file('side\n'), 'side'); p.git('checkout', '-q', 'main'); p.commit(file('main\n'), 'main');
  p.git('config', 'merge.evil.driver', p.program('merge', 'true;')); p.git('merge', '-q', '-m', 'Merge', 'side');
  const merge = p.git('rev-parse', 'HEAD'), { own } = { own: { 'merge.evil.driver': [p.git('config', 'merge.evil.driver')] } };
  p.ran();
  assert.deepEqual([(await history.changedMerges(p.cwd, [merge], own)).size, p.ran()], [0, ['merge']]);
  // Without the driver the two sides do not agree, so a person or a program decided here.
  assert.deepEqual([[...await history.changedMerges(p.cwd, [merge], {})], p.ran()], [[merge], []]);
});

test('T4-31 a question about signed commits does not start the program that looks at signatures', async t => {
  const p = watched(await stateProject(t));
  p.git('-c', `gpg.program=${p.own}`, 'commit', '-q', '-S', '--allow-empty', '-m', 'signed'); p.git('config', 'gpg.program', p.signer); p.git('config', 'log.showSignature', 'true'); p.ran();
  // As the scan for secrets asks, and the look for checkpoints that are old.
  for (const words of [['log', '-m', '--format=%H', '--raw', 'HEAD'], ['log', '--first-parent', '--format=%ct', 'HEAD']]) {
    const { stdout } = await ask(words, { cwd: p.cwd });
    assert.deepEqual([stdout.length > 0, p.ran()], [true, []], words.join(' '));
    p.git(...words);
    assert.deepEqual(p.ran(), ['gpg']);
  }
});
