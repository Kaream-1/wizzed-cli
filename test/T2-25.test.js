'use strict';
// R2-25: accepted work is recognised on the target branch, also after a squash merge. Every other commit there is reported.
const test = require('node:test'), assert = require('assert');
const fs = require('fs');
const { stateProject, NAME } = require('./state-project.js');
const { here } = require('./owner.js');
const { decide } = require('../core/decide.js');
const accepted = require('../core/accepted.js');
const { startWz } = require('./helpers.js');

const names = ['p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'p-6', 'p-7'];
const lines = Array.from({ length: 60 }, (_, i) => `line ${i}`), text = more => lines.map((l, i) => more[i] ?? l).join('\n') + '\n';

test('T2-25: a merge, a squash merge, and one of each with an extra change', async t => {
  here(t);
  const p = await stateProject(t, { packages: Object.fromEntries(names.map(n => [n, { touches: [`${n}/**`, 'shared.txt'] }])) }), g = p.git;
  p.commit({ 'shared.txt': text({}), 'latin.bin': '' });
  const say = async (id, sha, decision = 'accept', more = {}) => {
    const target = g('rev-parse', 'main'), base = g('merge-base', 'main', sha);
    return decide({ project: NAME, type: 'change', name: id, commit: sha, level: 'ordinary', decision, reason: 'x', details: { target, base, files: await accepted.patchOf(p.cwd, base, sha) }, ...more }, '');
  };
  // The work of a package on its own branch, accepted, and the target branch open again.
  const done = async (id, files) => { const w = await p.work(id, { merge: false, files }); await say(id, w.sha); g('checkout', '-q', 'main'); return w; };
  const look = async () => { const r = await p.wz(null, 'state'); return { r, strange: r.data.accepted.strange.map(s => s.message), merged: r.data.packages.filter(x => x.decided?.merged).map(x => x.package) }; };
  const squash = (branch, message) => { g('merge', '-q', '--squash', branch); g('commit', '-qm', message); };

  await t.test('before the first decision nothing is reported', async () => {
    const { r } = await look();
    assert.deepEqual([r.data.accepted.since, r.data.accepted.strange], [null, []]);
  });
  await t.test('a merge', async () => {
    const w = await done('p-1');
    assert.deepEqual((await look()).merged, []);
    g('merge', '-q', '--no-ff', '-m', 'Merge p-1', w.branch);
    const { strange, merged } = await look();
    assert.deepEqual([strange, merged], [[], ['p-1']]);
  });
  await t.test('a squash merge, also when the branch and its commits are gone, and others changed the same file at another place', async () => {
    const w = await done('p-2', { 'p-2/a.txt': 'two\n', 'shared.txt': text({ 50: 'changed by p-2' }) }), other = await done('p-3', { 'p-3/a.txt': 'three\n', 'shared.txt': text({ 2: 'changed by p-3\nand one more' }) });
    g('merge', '-q', '--no-ff', '-m', 'Merge p-3', other.branch);
    squash(w.branch, 'p-2 as one commit');
    g('branch', '-qD', w.branch); g('reflog', 'expire', '--expire=now', '--all'); g('gc', '-q', '--prune=now');
    const { strange, merged } = await look();
    assert.deepEqual([strange, merged], [[], ['p-1', 'p-2', 'p-3']]);
    assert.deepEqual((await look()).r.data.differences.filter(d => d.kind === 'unexplained_commit'), [], 'nobody has to explain the commit, so the next claim goes on');
  });
  await t.test('a squash merge with an extra change', async () => {
    const w = await done('p-4');
    g('merge', '-q', '--squash', w.branch);
    p.commit({ 'p-4/a.txt': 'p-4\nand something else\n' }, 'p-4 with more');
    const { strange, merged } = await look();
    assert.deepEqual([strange, merged.includes('p-4')], [['p-4 with more'], false]);
  });
  await t.test('a merge with an extra change', async () => {
    const w = await done('p-5');
    g('merge', '-q', '--no-ff', '--no-commit', w.branch);
    p.commit({ 'extra.txt': 'x\n' }, 'Merge p-5 with more');
    const { strange } = await look();
    assert.deepEqual(strange, ['Merge p-5 with more', 'p-4 with more']);
  });
  await t.test('a commit after the yes, a direct commit, and a revert', async () => {
    const w = await done('p-6');
    g('checkout', '-q', w.branch); p.commit({ 'p-6/late.txt': 'x\n' }, 'Late change'); g('checkout', '-q', 'main');
    g('merge', '-q', '--no-ff', '-m', 'Merge p-6', w.branch);
    p.commit({ 'direct.txt': 'x\n' }, 'Direct');
    g('revert', '--no-edit', '-m', '1', g('rev-list', '--merges', '--grep=^Merge p-1$', 'main'));
    const { strange, r } = await look();
    assert.deepEqual(strange.slice(0, 4), ['Revert "Merge p-1"', 'Direct', 'Merge p-6', 'Late change']);
    assert.ok(r.warnings.some(w => w.code === 'NOT_ACCEPTED' && /: 6 commits/.test(w.message)));
  });
  await t.test('a yes that was taken back does not count', async () => {
    const w = await done('p-7');
    g('merge', '-q', '--no-ff', '-m', 'Merge p-7', w.branch);
    assert.ok(!(await look()).strange.includes('Merge p-7'));
    await say('p-7', w.sha, 'reject');
    assert.ok((await look()).strange.includes('Merge p-7'));
  });
});

test('T2-25: lines written by hand before this command, and bytes that are no text', async t => {
  here(t);
  const p = await stateProject(t), g = p.git, place = p.at('records', 'approvals');
  const one = p.commit({ 'a.txt': '1\n' }, 'One'), two = p.commit({ 'a.txt': '2\n' }, 'Two'); p.commit({ 'a.txt': '3\n' }, 'Three');
  fs.mkdirSync(place, { recursive: true });
  const line = commit => JSON.stringify({ at: '2026-12-24T10:00:00Z', package: null, commit, decision: 'accept', by: 'owner', note: '' });
  const write = more => fs.writeFileSync(p.at('records', 'approvals', `${NAME}.jsonl`), more);
  write(`${line(one)}\n${line(two)}\n`);
  const r = await p.wz(null, 'state');
  assert.deepEqual([r.data.accepted.since, r.data.accepted.strange.map(s => s.message)], [one, ['Three']]);
  write(`${line(one)}\nnot json\n`);
  assert.equal((await p.wz(null, 'state')).errors[0].code, 'DAMAGED_RECORD');
  // Two bytes that are both unreadable as text are still two different ones.
  g('checkout', '-q', '-b', 'x'); fs.writeFileSync(`${p.cwd}/l.txt`, Buffer.from([0xe4, 10])); const a = p.commit({}, 'a');
  g('checkout', '-q', '-b', 'y', 'main'); fs.writeFileSync(`${p.cwd}/l.txt`, Buffer.from([0xf6, 10])); const b = p.commit({}, 'b');
  const [m, n] = [await accepted.patchOf(p.cwd, g('rev-parse', 'main'), a), await accepted.patchOf(p.cwd, g('rev-parse', 'main'), b)];
  assert.notEqual(m[0].moved, n[0].moved);
});
