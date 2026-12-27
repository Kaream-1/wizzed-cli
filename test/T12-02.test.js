'use strict';
// R12-02: a returned or rejected package has a reason from the list. What the owner changes in accepted work is "observed", with the difference
// and without a reason. No answer creates nothing. The commands of a person at a terminal are in T12-02-reason.test.js.
const test = require('node:test'), assert = require('assert');
const fs = require('fs');
const { stateProject, NAME } = require('./state-project.js');
const { here } = require('./owner.js');
const { decide } = require('../core/decide.js');
const { load } = require('../core/profile.js');
const accepted = require('../core/accepted.js'), outcome = require('../core/outcome.js');

const names = ['p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'p-6'], lines = Array.from({ length: 30 }, (_, i) => `line ${i}`), text = more => lines.map((l, i) => more[i] ?? l).join('\n') + '\n';

test('T12-02: changes to accepted work, and no answer', async t => {
  here(t);
  const p = await stateProject(t, { packages: Object.fromEntries(names.map(n => [n, { touches: [`${n}/**`, ...(['p-1', 'p-5'].includes(n) ? ['shared.txt'] : [])] }])) }), g = p.git;
  p.commit({ 'shared.txt': text({}) });
  const say = async (id, sha) => { const target = g('rev-parse', 'main'), base = g('merge-base', 'main', sha); return decide({ project: NAME, type: 'change', name: id, commit: sha, level: 'ordinary', decision: 'accept', details: { target, base, files: await accepted.patchOf(p.cwd, base, sha) } }, ''); };
  const done = async (id, files) => { const w = await p.work(id, { merge: false, files }); await say(id, w.sha); g('checkout', '-q', 'main'); return w; };
  const look = async () => { const { target, profile } = await load(p.cwd), r = await outcome.settle({ root: p.cwd, target, profile, commit: target.commit, branch: 'main' }); return { ...r, of: id => r.outcomes.find(o => o.package === id) }; };
  const brief = o => [o.feedback, o.observed.map(c => c.files)];
  const file = (path, added, removed) => ({ path, added, removed });

  await t.test('nothing decided: no outcome, and no file', async () => { const r = await look(); assert.deepEqual([r.outcomes, fs.existsSync(r.file)], [[], false]); });
  const one = await done('p-1', { 'p-1/a.txt': 'a\nb\nc\nd\n', 'p-1/[x].bin': 'x\0y', 'shared.txt': text({ 5: 'mine' }) });
  g('merge', '-q', '--no-ff', '-m', 'Merge p-1', one.branch);
  await t.test('accepted and merged as it was', async () => assert.deepEqual(brief((await look()).of('p-1')), ['explicit', []]));
  await t.test('another place of the same file is no change to it, and neither is a new file', async () => {
    p.commit({ 'shared.txt': text({ 5: 'mine', 25: 'theirs' }), 'p-1/new.txt': 'new\n' }, 'Elsewhere');
    assert.deepEqual(brief((await look()).of('p-1')), ['explicit', []]);
  });
  await t.test('the owner corrects a line, and adds one between two others', async () => {
    const sha = p.commit({ 'p-1/a.txt': 'a\nB\nc\nnew\nd\n' }, 'Better'), { of, added } = await look(), o = of('p-1');
    assert.deepEqual([added, ...brief(o)], [['p-1'], 'observed', [[file('p-1/a.txt', 2, 1)]]]);
    assert.deepEqual([o.observed[0].commit, o.observed[0].from, o.decision, o.decisions.length], [sha, g('rev-parse', `${sha}~1`), 'accept', 1]);
    assert.ok(!JSON.stringify(o.observed).includes('Better'), 'the message could be read as a reason');
  });
  await t.test('the owner adds that commit to the package by hand: it stays a change after the yes', async () => {
    const all = (await p.wz(null, 'state')).data.differences, key = word => all.find(d => d.message.includes(word)).key;
    p.ok(await p.wz(null, 'state', 'p-1', '--answer', key('Better'), 'adopt'));
    p.ok(await p.wz(null, 'state', 'p-1', '--answer', key('Elsewhere'), 'set-aside'));
    const { of, added } = await look();
    assert.deepEqual([added, ...brief(of('p-1'))], [[], 'observed', [[file('p-1/a.txt', 2, 1)]]]);
  });
  await t.test('a squash with something else in it: only the difference', async () => {
    const w = await done('p-2', { 'p-2/a.txt': 'a\nb\n', 'p-2/b.txt': 'same\n' });
    g('merge', '-q', '--squash', w.branch); p.write({ 'p-2/a.txt': 'a\nB\n' }); g('add', '-A'); g('commit', '-qm', 'p-2');
    assert.deepEqual(brief((await look()).of('p-2')), ['observed', [[file('p-2/a.txt', 1, 1)]]]);
  });
  await t.test('a merge with something else in it', async () => {
    const w = await done('p-3', { 'p-3/a.txt': 'a\n' });
    g('merge', '-q', '--no-ff', '--no-commit', w.branch); p.write({ 'p-3/a.txt': 'A\n' }); g('add', '-A'); g('commit', '-qm', 'Merge p-3');
    const o = (await look()).of('p-3');
    assert.deepEqual([...brief(o), o.observed[0].from], ['observed', [[file('p-3/a.txt', 1, 1)]], null]);
  });
  await t.test('the work of another package on the same lines is not the owner\'s', async () => {
    const w = await done('p-4', { 'p-4/a.txt': 'a\n' });
    g('merge', '-q', '--no-ff', '-m', 'Merge p-4', w.branch);
    await p.work('p-5', { files: { 'shared.txt': text({ 5: 'p-5', 25: 'theirs' }) } });
    const r = await look();
    assert.deepEqual([brief(r.of('p-4')), r.of('p-1').observed.length, r.of('p-5')], [['explicit', []], 1, undefined]);
  });
  await t.test('neither is a commit that the owner added to another package by hand', async () => {
    p.commit({ 'p-1/a.txt': 'a\nB\nC\nnew\nd\n', 'p-1/[x].bin': 'x\0z' }, 'For p-5');
    const { observed } = (await look()).of('p-1');
    assert.deepEqual([observed.length, observed[1].files], [2, [file('p-1/[x].bin', null, null), file('p-1/a.txt', 1, 1)]], 'a file without lines counts as a whole');
    const { key } = (await p.wz(null, 'state')).data.differences.find(d => d.message.includes('For p-5'));
    p.ok(await p.wz(null, 'state', 'p-5', '--answer', key, 'adopt'));
    assert.equal((await look()).of('p-1').observed.length, 1);
  });
  await t.test('an open question for 30 days creates nothing', async () => {
    const w = await p.work('p-6', { merge: false }), before = fs.readFileSync((await look()).file, 'utf8');
    const now = Date.now; Date.now = () => now() + 30 * 24 * 60 * 60 * 1000;
    try {
      const r = await look();
      assert.deepEqual([r.added, r.waiting, r.of('p-6')], [[], [{ package: 'p-6', commit: w.sha, feedback: 'none' }], undefined]);
    } finally { Date.now = now; }
    assert.equal(fs.readFileSync((await look()).file, 'utf8'), before);
  });
});
