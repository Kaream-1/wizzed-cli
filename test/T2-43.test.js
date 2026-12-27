'use strict';
// R2-43: a check for `behaves` and one for `safe` are expected of every component; what is missing is named, and blocks nothing.
const { describe, test } = require('node:test'), assert = require('assert');
const { claimed, node } = require('./claimed-project.js');
const { missing } = require('../core/proof.js');
const { parse } = require('../core/profile.js');
const documentation = Object.keys(require('../schema/defaults.json').documentation.kinds).map(kind => ({ kind, reason: 'Not the subject of this test' }));
const sample = require('./sample-profile.js');

const WHY = 'Text only, nothing runs';
const component = (id, more) => ({ id, path: id, kind: 'part', runsOn: [], packs: [], familiar: true, documentsLeftOut: documentation, ...more });
// Both kinds, no test of behaviour, no security check, a gap with a reason, and one whose check matches none of its files.
const five = p => {
  p.components = [component('both'), component('untried'), component('unsafe'), component('notes', { checksLeftOut: [{ purpose: 'safe', reason: WHY }] }), component('beside')];
  p.checks = [
    node('unit', '', { when: ['both/**', 'unsafe/*.txt', 'notes/**', 'beside/none/**'] }),
    node('audit', '', { purpose: 'safe', when: ['both/code.txt', 'untried/**', 'beside/**'] }),
    node('build', '', { purpose: 'builds', when: ['**'] }),
  ];
};
const FILES = ['both/code.txt', 'untried/code.txt', 'unsafe/code.txt', 'notes/a.txt', 'beside/code.txt'];
const start = Object.fromEntries(FILES.map(f => [f, 'x']));
const GAPS = ['untried behaves open', 'unsafe safe open', 'notes safe left out', 'beside behaves open'];
const shown = gaps => gaps.map(g => `${g.component} ${g.purpose} ${g.reason === null ? 'open' : 'left out'}`);
const gapsOf = r => shown(r.data.missingProof), said = r => r.warnings.filter(w => w.code === 'NO_PROOF').map(w => w.message);

test('T2-43 which kinds are missing', () => {
  const p = sample(); five(p);
  assert.deepEqual(shown(missing(p, FILES)), GAPS);
  assert.equal(missing(p, FILES).find(g => g.component === 'notes').reason, WHY);
  assert.deepEqual(missing(p, FILES, ['both']), []);
  assert.deepEqual(shown(missing(p, [...FILES, 'beside/none/a.txt'])), GAPS.slice(0, 3));
  // A file belongs to the longest path only, so the check of an inner component proves nothing about the outer one.
  p.components = [component('all', { path: '.' }), component('inner', { path: 'both' })];
  assert.deepEqual(shown(missing(p, ['both/code.txt', 'README.md'])), ['all behaves open', 'all safe open']);
  p.checks = [];
  assert.equal(missing(p, FILES).length, 4, 'a gate without checks is not good');
});

test('T2-43 a reason must say something', () => {
  for (const reason of ['', ' ']) {
    const p = sample(); p.components[1].checksLeftOut = [{ purpose: 'safe', reason }];
    assert.throws(() => parse(JSON.stringify(p)), e => e.exitCode === 2 && /checksLeftOut\[0\]\.reason/.test(e.message));
  }
});

describe('T2-43', { concurrency: 2 }, () => {
  test('T2-43 wz profile --check names the gaps of all components', async t => {
    const p = await claimed(t, [], { claim: false, change: five, files: start });
    // The profile lies on the target branch, and so do the files that count.
    const { git } = require('./helpers.js'), branch = git(p.cwd, 'branch', '--show-current');
    git(p.cwd, 'checkout', '-q', 'main'); git(p.cwd, 'merge', '-q', '--ff-only', branch); git(p.cwd, 'checkout', '-q', branch);
    const r = await p.wz(['profile', '--check']);
    assert.deepEqual([r.exitCode, gapsOf(r)], [0, GAPS], JSON.stringify(r.errors));
    assert.match(said(r)[0], /: untried: behaves; unsafe: safe; beside: behaves$/);
  });

  test('T2-43 the final check names those of the touched components, raises no class and blocks nothing', async t => {
    const p = await claimed(t, [], { change: five, files: { 'both/code.txt': 'x', 'notes/a.txt': 'x' } }), quiet = await p.final();
    // Wizzed's own scan has the purpose `safe` and ran, and still counts for no component.
    assert.deepEqual([quiet.exitCode, quiet.data.ready, gapsOf(quiet), said(quiet), quiet.data.scans.map(s => s.purpose)], [0, true, ['notes safe left out'], [], ['safe']], JSON.stringify(quiet.errors));
    p.commit({ 'unsafe/code.txt': 'x', 'both/code.txt': 'y' });
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, r.data.class.class, gapsOf(r), said(r).length], [0, true, 'ordinary', ['unsafe safe open', 'notes safe left out'], 1]);
    const s = await p.status(), ci = await p.wz(['check', '--ci']);
    assert.deepEqual([gapsOf(s), said(s).length, gapsOf(ci), said(ci).length], [gapsOf(r), 1, gapsOf(r), 1]);
  });
});
