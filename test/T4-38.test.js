'use strict';
// R4-38: wz objective --trace follows each item to its proof and each commit back to an item. Planted: a commit without a package, an item without evidence, and a
// package without an item. Each gap stands on the milestone page too.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { milestoneProject, P, ID, NAME } = require('./milestone-project.js');
const { pack, criterion, plan, contract } = require('./objective-project.js');
const { serving } = require('../core/trace.js');

const trace = async p => p.ok(await p.wz(null, 'objective', '--trace', ID)), kinds = r => r.data.gaps.map(g => [g.kind, g.id]);

test('T4-38 what a package serves: directly, through one that needs it, as a repair, or nothing', () => {
  const made = plan(x => { x.milestones[0].packages = [pack(P(1), { acceptance: [criterion('ready')] }), pack(P(2), { acceptance: [criterion('ready')], needs: [P(1)] }), pack(P(3), { needs: [P(2)] }), pack(P(4), { acceptance: [criterion('ready')] }), pack(`${ID}-m1-fix-1`, { acceptance: [criterion('check-1')] })]; });
  assert.deepEqual(Object.fromEntries([...serving(made, contract())].map(([n, s]) => [n, [s.items.join(), s.how]])),
    { [P(1)]: ['a1', `needed by ${P(2)}`], [P(2)]: ['a1', `needed by ${P(3)}`], [P(3)]: ['a1', 'directly'], [P(4)]: ['', null], [`${ID}-m1-fix-1`]: ['a1,a2', 'repairs m1'] });
});

test('T4-38 the way from each item to its proof and back, and the three gaps, also on the milestone page', async t => {
  const packages = [pack(P(1), { acceptance: ['a1', 'a2'].map(criterion) }), pack(P(2), { acceptance: [criterion('tidy')] })], p = await milestoneProject(t, { packages });
  let r = await trace(p);
  assert.deepEqual(kinds(r), [['package', P(2)]], 'what is not built yet is no gap');
  const one = await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  r = await trace(p);
  const [first] = r.data.packages;
  assert.deepEqual([first.commits, first.tip, first.reviews.map(x => [x.kind, x.verdict]), first.evidence.map(e => [e.id, e.passed]), first.sessions.length >= 0], [[one.tip], one.tip, [['general', 'pass']], [['a1', true], ['a2', true]], true]);
  assert.deepEqual([r.data.items.map(i => [i.id, i.proven, i.packages]), kinds(r)], [[['a1', true, [P(1)]], ['a2', true, [P(1)]], ['a3', false, []]], [['package', P(2)]]]);
  assert.match(r.text, /a1 {2}proven: A file appears \(check:unit\)\n {3}obj-1-p1, integrated: .*1 commit up to [0-9a-f]{12}; .*general review: pass/);
  assert.match(r.text, /Gaps: 1\n {3}obj-1-p2 \(Title of obj-1-p2\) serves no acceptance item/);

  await p.integrated(2, { 'src/export/two.txt': 'two\n' });
  const offer = await p.look();
  assert.ok(offer.offered, JSON.stringify(offer.problems));

  // The evidence of the first package is not on this device any more.
  const gone = file => { if (fs.readFileSync(file, 'utf8').includes(one.tip)) fs.rmSync(file); };
  for (const f of fs.readdirSync(p.at('records', 'evidence', NAME), { recursive: true, withFileTypes: true })) if (f.isFile()) gone(path.join(f.parentPath, f.name));
  r = await trace(p);
  assert.deepEqual(kinds(r), [['evidence', 'a1'], ['evidence', 'a2'], ['package', P(2)]]);
  assert.match(r.data.gaps[0].message, /^a1 is built, and there is no evidence for it on this device$/);
  const page = p.ok(await p.wz(null, 'objective', '--page', ID));
  for (const g of r.data.gaps) assert.ok(page.text.includes(g.message), `the page says: ${g.message}`);
});

test('T4-38 a commit that no package brought is named', async t => {
  const p = await milestoneProject(t, { packages: [pack(P(1), { acceptance: ['a1', 'a2'].map(criterion) })] });
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  p.git('checkout', '-q', `wz/obj/${ID}`); const stray = p.commit({ 'src/export/x.txt': 'x\n' }, 'Straight on the branch'); p.git('checkout', '-q', 'main');
  const r = await trace(p);
  assert.deepEqual(kinds(r), [['commit', stray]]);
  assert.match(r.text, new RegExp(`${stray.slice(0, 12)}  NO PACKAGE  Straight on the branch[^]*The commit ${stray.slice(0, 12)} \\(Straight on the branch\\) belongs to no package`));
});

test('T4-38 it needs an objective with a plan', async t => {
  const p = await milestoneProject(t, { start: false });
  assert.equal((await p.wz(null, 'objective', '--trace')).errors[0].code, 'WRONG_USE');
  assert.equal((await p.wz(null, 'objective', '--trace', 'obj-9')).errors[0].code, 'NO_OBJECTIVE');
});
