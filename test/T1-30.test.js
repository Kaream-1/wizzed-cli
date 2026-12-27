'use strict';
// R1-30: six kinds of documentation are expected of every component; what is missing is named, and blocks nothing.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed, node } = require('./claimed-project.js');
const { put } = require('./documented-project.js');
const { missing, report } = require('../core/documents.js');
const { parse } = require('../core/profile.js');
const sample = require('./sample-profile.js');

const KINDS = ['start', 'use', 'reference', 'develop', 'operate', 'changes'];
const component = (id, more) => ({ id, path: id, kind: 'part', runsOn: [], packs: [], familiar: true, ...more });
// Five components: a file per kind, one README for all, a missing kind, a kind left out with a reason, and one whose files are named by a pattern.
const five = p => {
  p.components = [component('each'), component('single'), component('gap'), component('left', { documentsLeftOut: [{ kind: 'operate', reason: 'Runs only when a person starts it' }] }), component('wide')];
  p.documents = [
    ...KINDS.map(k => ({ kinds: [k], components: ['each'], paths: [`each/${k}.md`] })),
    { kinds: KINDS, components: ['single'], paths: ['single/README.md'] },
    { kinds: KINDS.filter(k => k !== 'changes'), components: ['gap'], paths: ['gap/README.md'] },
    { kinds: KINDS.filter(k => k !== 'operate'), components: ['left'], paths: ['left/README.md'] },
    { kinds: KINDS, components: ['wide'], paths: ['wide/**/*.md'] },
  ];
};
const texts = Object.fromEntries([...KINDS.map(k => `each/${k}.md`), 'single/README.md', 'gap/README.md', 'left/README.md', 'wide/a/b.md'].map(f => [f, '# Text\n']));
const project = (t, more = () => {}, options = {}) => claimed(t, [node('unit', '')], { change(p, at) { five(p); for (const c of p.components) c.checksLeftOut = notProven; put(at, texts); more(p); }, ...options });
const notProven = ['behaves', 'safe'].map(purpose => ({ purpose, reason: 'Not the subject of this test' }));
const gapsOf = r => r.data.missingDocuments.map(g => `${g.component} ${g.kind} ${g.reason === null ? 'open' : 'left out'}`);
const codes = r => r.warnings.map(w => w.code).filter(c => !['NO_PACKAGE_FILE', 'CODE_WITHOUT_TEST'].includes(c)); // The package of the claim has no file here, and its change no test.

test('T1-30 which kinds are missing', () => {
  const p = { ...sample() }; five(p);
  assert.deepEqual(missing(p, Object.keys(texts)), [{ component: 'gap', kind: 'changes', reason: null }, { component: 'left', kind: 'operate', reason: 'Runs only when a person starts it' }]);
  assert.deepEqual(missing(p, Object.keys(texts), ['each', 'single']), []);
  delete p.documents;
  assert.equal(missing(p, Object.keys(texts)).length, 30, 'a profile that names no document');
  // One file can serve several components.
  p.documents = [{ kinds: KINDS, components: p.components.map(c => c.id), paths: ['README.md'] }];
  assert.deepEqual(missing(p, ['README.md']), []);
  assert.equal(report([]).warnings.length, 0);
});

test('T1-30 a reason must say something', () => {
  const p = sample(); p.components[1].documentsLeftOut = [{ kind: 'operate', reason: '' }];
  assert.throws(() => parse(JSON.stringify(p)), e => e.exitCode === 2 && /documentsLeftOut\[0\]\.reason/.test(e.message));
});

describe('T1-30', { concurrency: 2 }, () => {
  test('T1-30 wz profile --check names the gaps of all components', async t => {
    const p = await project(t, () => {}, { claim: false }), r = await p.wz(['profile', '--check']);
    assert.deepEqual([r.exitCode, gapsOf(r)], [0, ['gap changes open', 'left operate left out']]);
    assert.match(r.warnings.find(w => w.code === 'NO_DOCUMENT').message, /: gap: changes$/);
  });

  test('T1-30 a named file that does not exist is an error, on the target branch and in the worktree', async t => {
    const p = await project(t, () => {}, { claim: false }), file = path.join(p.cwd, 'wizzed.json'), profile = JSON.parse(fs.readFileSync(file, 'utf8'));
    profile.documents[0].paths.push('each/none.md');
    p.write({ 'wizzed.json': JSON.stringify(profile) });
    const here = await p.wz(['profile', '--check']);
    assert.deepEqual([here.exitCode, p.codes(here)], [2, ['INVALID_FILE']]);
    assert.equal(here.errors[0].message, 'wizzed.json in the worktree: documents[0].paths[1]: no file matches "each/none.md"');
    // A new file that is not committed yet is there, one that is deleted is not.
    p.write({ 'each/none.md': 'x' });
    assert.deepEqual(codes(await p.wz(['profile', '--check'])), ['PROFILE_DIFFERS', 'NO_DOCUMENT']);
    fs.rmSync(path.join(p.cwd, 'each', 'none.md')); fs.rmSync(path.join(p.cwd, 'each', 'use.md'));
    assert.equal((await p.wz(['profile', '--check'])).errors.length, 2);

    const q = await project(t, x => { x.documents[0].paths = ['each/none.md']; }, { claim: false }), there = await q.wz(['profile', '--check']);
    assert.deepEqual([there.exitCode, there.errors.map(e => e.message)], [2, ['wizzed.json on main: documents[0].paths[0]: no file matches "each/none.md"']]);
    assert.equal((await q.wz(['profile'])).exitCode, 0, 'without --check the profile is only shown');
  });

  test('T1-30 the final check names those of the touched components, and blocks nothing', async t => {
    const p = await project(t, () => {}, { files: { 'each/code.txt': 'x', 'left/code.txt': 'x' } });
    const quiet = await p.final();
    assert.deepEqual([quiet.exitCode, quiet.data.ready, gapsOf(quiet), codes(quiet)], [0, true, ['left operate left out'], []]);
    p.commit({ 'gap/code.txt': 'x' });
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, r.data.class.class, gapsOf(r), codes(r)], [0, true, 'ordinary', ['gap changes open', 'left operate left out'], ['NO_DOCUMENT']]);
  });

  test('T1-30 without documents in the profile every kind of a touched component is named', async t => {
    const p = await project(t, x => { delete x.documents; }, { files: { 'wide/code.txt': 'x' } }), r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, gapsOf(r)], [0, true, KINDS.map(k => `wide ${k} open`)]);
    assert.deepEqual(r.data.notNamed, ['links and examples: the profile names no document', 'entry points: the profile names no command that lists them']);
  });
});
