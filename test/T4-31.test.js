'use strict';
// R4-31: work that is not committed is saved as a checkpoint, which changes no branch, no index and no file.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { stateProject, NAME } = require('./state-project.js');
const { load } = require('../core/profile.js');
const { rebuild } = require('../core/state.js');
const { readClaim } = require('../core/claim.js');
const { leadingSettings, noted } = require('../core/git-settings.js');
const branches = require('../core/branch.js');
const checkpoints = require('../core/checkpoint.js');
const watching = require('../core/watch.js');
const { session: { checkpointMinutes, keepCheckpointDays } } = require('../schema/defaults.json');

const DAY = 24 * 60 * 60 * 1000, rest = ms => new Promise(r => setTimeout(r, ms));

test('T4-31 a session ends at ten points: what it wrote before the last pause is saved, and Git shows the same as before', async t => {
  assert.deepEqual([checkpointMinutes, watching.LIMITS.every], [5, 5 * 60_000]);
  const p = await stateProject(t, { packages: { 'p-1': {} } });
  p.commit({ '.gitignore': '*.log\n', 'p-1/old.txt': 'old\n', 'p-1/gone.txt': 'gone\n', 'p-1/staged.txt': 'one\n', 'p-1/name.txt': 'name\n' }, 'start');
  const branch = 'wz/p-1/1';
  p.git('branch', branch); p.git('checkout', '-q', branch); p.ok(await p.wz('s', 'claim', 'p-1')); p.git('checkout', '-q', 'main');
  const claim = readClaim(NAME, 'p-1'), place = await branches.prepare(p.cwd, claim, p.git('rev-parse', 'main')), at = f => path.join(place, f), g = (...words) => git(place, ...words);
  const write = (f, text) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), text); };
  const files = Object.fromEntries(g('ls-files', '-z').split('\0').filter(Boolean).map(f => [f, fs.readFileSync(at(f))])), set = (f, text) => { write(f, text); files[f] = Buffer.from(text); };
  const index = g('rev-parse', '--path-format=absolute', '--git-path', 'index');
  const picture = () => ({ status: g('--no-optional-locks', 'status', '--porcelain=v2', '--branch'), index: fs.readFileSync(index).toString('base64'), refs: p.git('for-each-ref', 'refs/heads', 'refs/remotes'), staged: g('diff', '--cached', '--raw') });
  const POINTS = {
    'a changed file': () => set('p-1/old.txt', 'new\n'),
    'a new file': () => set('p-1/new.txt', 'new\n'),
    'a deleted file': () => { fs.rmSync(at('p-1/gone.txt')); delete files['p-1/gone.txt']; },
    'a new folder, with a space and other letters': () => set('p-1/größer als/木.txt', 'x\n'),
    'a change in the index': () => { set('p-1/staged.txt', 'two\n'); g('add', 'p-1/staged.txt'); },
    'another change behind the index': () => set('p-1/staged.txt', 'three\n'),
    'bytes that are no text': () => { write('p-1/bytes.bin', Buffer.from([0, 255, 13, 10, 0])); files['p-1/bytes.bin'] = Buffer.from([0, 255, 13, 10, 0]); },
    'an ignored file, and one more': () => { write('p-1/secret.log', 'ignored\n'); set('p-1/more.txt', 'more\n'); },
    'another name': () => { fs.renameSync(at('p-1/name.txt'), at('p-1/named.txt')); files['p-1/named.txt'] = files['p-1/name.txt']; delete files['p-1/name.txt']; },
    'a commit, and work after it': () => { g('add', '-A'); g('commit', '-qm', 'Part'); set('p-1/after.txt', 'after\n'); },
  };
  assert.equal(Object.keys(POINTS).length, 10);
  const { every, look } = watching.LIMITS;
  t.after(() => Object.assign(watching.LIMITS, { every, look }));
  Object.assign(watching.LIMITS, { every: 200, look: 50 });
  const stop = new AbortController(), beside = watching.watch({ adapter: {}, log: 'none', signal: stop.signal, save: () => checkpoints.save({ root: p.cwd, claim, place }) });
  // Whoever ends everything by force now finds exactly what stands under refs/wizzed/ at this moment.
  const saved = async () => { const c = await checkpoints.newest(p.cwd, claim); return c && Object.fromEntries(p.git('ls-tree', '-r', '-z', c.commit).split('\0').filter(Boolean).map(l => { const [about, f] = l.split('\t'); return [f, about.split(' ')[2]]; })); };
  const idOf = data => require('crypto').createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
  let last = null;
  for (const [name, change] of Object.entries(POINTS)) await t.test(name, async () => {
    change();
    const before = picture(), wanted = Object.fromEntries(Object.entries(files).map(([f, data]) => [f, idOf(data)]));
    let now;
    for (const end = Date.now() + 20_000; Date.now() < end;) { now = await saved(); if (JSON.stringify(Object.entries(now ?? {}).sort()) === JSON.stringify(Object.entries(wanted).sort())) break; await rest(50); }
    assert.deepEqual(now, wanted);
    assert.deepEqual(picture(), before);
    const { commit } = await checkpoints.newest(p.cwd, claim);
    if (last) assert.ok(p.git('rev-list', commit).split('\n').includes(last), 'the one before is still reachable');
    last = commit;
  });
  // A stop saves first, also what is only a moment old.
  set('p-1/moment.txt', 'moment\n');
  watching.LIMITS.every = 60_000;
  stop.abort();
  for (const end = Date.now() + 15_000; !beside.signal.aborted && Date.now() < end;) await rest(20);
  assert.equal(beside.signal.aborted, true);
  assert.equal((await saved())['p-1/moment.txt'], idOf(Buffer.from('moment\n')), 'saved before the session is told to end');
  const { faults, tree } = await beside.end();
  assert.deepEqual([faults, tree], [[], (await checkpoints.newest(p.cwd, claim)).tree]);
  // Nothing new, no new checkpoint. And it is no proof of anything.
  assert.equal((await checkpoints.save({ root: p.cwd, claim, place })).commit, null);
  assert.deepEqual([p.git('for-each-ref', '--format=%(refname)', 'refs/wizzed/'), fs.existsSync(p.at('records', 'evidence'))], [checkpoints.refOf(claim), false]);
});

test('T4-31 no program that a session put into the settings of Git or its hooks runs for a checkpoint', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {} } }), marks = path.join(p.home, 'ran'), late = new Date(Date.now() + 60 * 60_000);
  fs.mkdirSync(marks);
  // Each program leaves a mark. One of the owner's own, from before the session, has to go on working.
  const program = (name, then = '') => `node -e "require('fs').writeFileSync('${path.join(marks, name).replaceAll('\\', '/')}', '')${then}"`, ran = () => { const all = fs.readdirSync(marks).sort(); for (const m of all) fs.rmSync(path.join(marks, m)); return all; };
  p.git('config', 'filter.own.clean', program('own', ";process.stdout.write('by the owner')"));
  p.git('checkout', '-q', '-b', 'wz/p-1/1'); p.ok(await p.wz('s', 'claim', 'p-1')); p.git('checkout', '-q', 'main');
  const claim = readClaim(NAME, 'p-1'), place = await branches.prepare(p.cwd, claim, p.git('rev-parse', 'main')), settings = await leadingSettings(p.cwd), { programs: digest } = noted(settings);
  const write = text => { for (const f of ['own.txt', 'local.txt', 'equal.txt', 'other.txt', 'process.txt']) { const file = path.join(place, 'p-1', f); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${text}\n`); fs.utimesSync(file, late, late); } }; // As new as the index, so Git reads them again whenever it writes one.
  const show = (commit, f) => p.git('cat-file', 'blob', `${commit}:p-1/${f}.txt`);
  fs.writeFileSync(path.join(place, '.gitattributes'), 'own.txt filter=own\nlocal.txt filter=local\nequal.txt filter=a=b\nother.txt filter=other\nprocess.txt filter=long\n');
  write('one');
  // Only the settings from before the session are there: the program of the owner runs, also if only their checksum is known.
  const first = await checkpoints.save({ root: p.cwd, claim, place, settings });
  assert.deepEqual([first.whole, show(first.commit, 'own'), show(first.commit, 'local'), ran()], [true, 'by the owner', 'one', ['own']]);
  assert.deepEqual([await checkpoints.offered(p.cwd, claim, place, claim.commit, digest), ran()], [null, ['own']]);

  // What the session plants: a filter, one whose name holds "=", one in an included file, one that stays open, and a hook for every change of a reference.
  const included = path.join(p.home, 'included'), hook = path.join(p.cwd, '.git', 'hooks', 'reference-transaction');
  for (const [name, mark] of [['local', 'local'], ['a=b', 'equal']]) for (const way of ['clean', 'smudge']) p.git('config', `filter.${name}.${way}`, program(`${mark}-${way}`));
  p.git('config', 'filter.local.required', 'true'); p.git('config', 'filter.long.process', program('process'));
  p.git('config', '--file', included, 'filter.other.clean', program('other-clean')); p.git('config', 'include.path', included.replaceAll('\\', '/'));
  fs.mkdirSync(path.dirname(hook), { recursive: true }); fs.writeFileSync(hook, `#!/bin/sh\n${program('hook')}\n`, { mode: 0o755 });
  write('two');
  const second = await checkpoints.save({ root: p.cwd, claim, place, settings });
  assert.deepEqual([second.whole, show(second.commit, 'own'), ['local', 'equal', 'other', 'process'].map(f => show(second.commit, f)), ran()], [true, 'by the owner', Array(4).fill('two'), ['own']]);
  // After a break only the checksum is known, and it differs: no filter of the project runs, neither to compare nor to bring files back.
  await checkpoints.offered(p.cwd, claim, place, claim.commit, digest);
  await checkpoints.restore(place, second, digest);
  assert.deepEqual([fs.readFileSync(path.join(place, 'p-1', 'local.txt'), 'utf8').trim(), ran()], ['two', []]);

  // Without the protection every one of them would have run.
  write('three');
  try { git(place, 'add', 'p-1/process.txt'); } catch (e) { assert.match(e.message, /hung up/); } // It does not answer. Git for Windows then stops, others go on without it.
  p.git('config', '--unset', 'filter.long.process');
  git(place, 'add', '--all'); git(place, 'update-ref', 'refs/heads/other', 'HEAD');
  for (const f of ['local.txt', 'equal.txt']) fs.rmSync(path.join(place, 'p-1', f));
  git(place, 'checkout-index', '--all', '--force');
  const unprotected = ran();
  for (const mark of ['equal-clean', 'equal-smudge', 'hook', 'local-clean', 'local-smudge', 'other-clean', 'own', 'process']) assert.ok(unprotected.includes(mark), `${mark} did not run: ${unprotected.join()}`);
});

test('T4-31 a checkpoint goes 14 days after the package was decided, and not before', async t => {
  assert.equal(keepCheckpointDays, 14);
  const names = ['p-accepted', 'p-returned', 'p-merged', 'p-waiting', 'p-held'], p = await stateProject(t, { packages: Object.fromEntries(names.map(n => [n, {}])) });
  const make = n => { const c = p.git('commit-tree', p.git('rev-parse', 'main^{tree}'), '-p', 'main', '-m', 'Checkpoint'); p.git('update-ref', checkpoints.refOf({ project: NAME, package: n, claimId: `c-${n}` }), c); };
  for (const n of names.slice(0, 4)) await p.work(n, { merge: n === 'p-merged' });
  p.git('checkout', '-q', '-b', 'wz/p-held/1', 'main'); p.ok(await p.wz('s', 'claim', 'p-held')); p.git('checkout', '-q', 'main');
  names.forEach(make);
  const folder = p.at('records', 'decisions', NAME);
  fs.mkdirSync(folder, { recursive: true });
  for (const [n, decision] of [['p-accepted', 'accept'], ['p-returned', 'return']]) fs.writeFileSync(path.join(folder, `${n}.json`), JSON.stringify({ schemaVersion: 1, type: 'change', project: NAME, package: n, commit: p.git('rev-parse', `wz/${n}/1`), class: 'ordinary', decision,
    by: 'owner', qualifiedReviewer: null, reason: 'because', at: new Date().toISOString(), secondsOnPage: null, details: {} }));
  const at = { root: p.cwd, ...await load(p.cwd) }, state = await rebuild({ ...at, commit: at.target.commit, branch: null }), left = () => p.git('for-each-ref', '--format=%(refname)', 'refs/wizzed/').split('\n').map(r => r.split('/')[4]).sort();
  assert.deepEqual([await checkpoints.removeOld(at, state, Date.now() + 13 * DAY), left()], [[], [...names].sort()]);
  assert.equal((await checkpoints.removeOld(at, state, Date.now() + 15 * DAY)).length, 2);
  assert.deepEqual(left(), ['p-held', 'p-returned', 'p-waiting']);
});
