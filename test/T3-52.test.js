'use strict';
// R3-52: packages stand in build order, in a product plan and in the plan of an objective. The rules themselves are tried in build-order.test.js too.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { check } = require('../core/product-plan-check.js');
const { arrange } = require('../core/product-plan-order.js');
const { startable, arrange: work } = require('../core/build-order.js');
const planCheck = require('../core/plan-check.js');
const { parsePlan } = require('../core/objectives.js');
const { read } = require('../core/product-plan.js');
const sample = require('./sample-profile.js');
const { contract, plan: objectivePlan, pack, criterion, json, ID } = require('./objective-project.js');
const { stateProject } = require('./state-project.js');
const { build, texts, model, viewOf, PROFILE, SPEC } = require('./plan-project.js');

const packs = (m, n) => m.phases[n].packages, P = n => `${SPEC}/phase-0${n}-sample.md`, bare = list => list.map(e => (e.message ?? e).replace(/^\S+\.md(?::\d+)?: /, ''));

// One planted fault each, in a product plan: what must be said, no more and no less.
const PLANTED = [
  ['a package above one it needs', m => { packs(m, 1).reverse(); packs(m, 1).push(packs(m, 1).shift()); }, ['WP1.02 stands above WP1.01, which it needs', 'WP1.01 has step 1 and stands below step 2']],
  ['a step that is too low', m => { packs(m, 1)[1][1] = 1; }, ['WP1.02 has step 1, too low: its needs allow step 2 at the earliest']],
  ['a step that is later than needed', m => { packs(m, 2)[1][1] = 3; }, ['WP2.02 has step 3, later than needed: step 2 is possible']],
  ['a need from an earlier phase that is used but not named', m => { packs(m, 2)[1][4] = 'Take back, with the search of WP1.03'; }, ['WP2.02 uses WP1.03 in its text, but does not name it as a need']],
  ['a package that waits for a whole phase without a reason', m => { packs(m, 2)[0][2] = 'every package of Phase 1'; }, ['WP2.01 waits for a whole phase without a reason: "every package of Phase 1"']],
  ['a need in a later phase', m => { packs(m, 1)[2][2] = '01, WP2.01'; }, ['WP1.03 needs WP2.01 of a later phase']],
  ['a package added at the end that an earlier one needs', m => { m.phases[1].requirements.push(['R1-04', 'S1-2', 'A list of all words is kept', 'agreed', 'Read it']); packs(m, 1)[2][2] = '01, 04'; packs(m, 1).push(['WP1.04', 1, '– (it needs nothing)', 'S', 'List of words', 'R1-04']); },
    ['WP1.03 stands above WP1.04, which it needs', 'WP1.04 has step 1 and stands below step 2']],
  ['a package without a need and without a reason', m => { packs(m, 1)[0][2] = '–'; }, ['WP1.01 names no need and gives no reason']],
];
for (const [name, change, expected] of PLANTED) test(`T3-52 product plan: ${name}`, async () => {
  const { plan } = await build(change);
  assert.deepEqual(bare(check(plan).errors).sort(), [...expected].sort());
});

test('T3-52 what stays quiet: work side by side over two phases, a reason, and IDs that no longer follow the order', async () => {
  const quiet = async change => assert.deepEqual(check((await build(change)).plan).errors, []);
  await quiet(); // WP2.01 needs only WP1.01 and stands beside WP1.02.
  await quiet(m => { packs(m, 2)[0][2] = 'every package of Phase 1 (it tests the whole phase)'; });
  await quiet(m => { m.phases[1].requirements.push(['R1-04', 'S1-2', 'A list of all words is kept', 'agreed', 'Read it']); packs(m, 1)[2][2] = '01, 04'; packs(m, 1).splice(1, 0, ['WP1.04', 1, '– (it needs nothing)', 'S', 'List of words', 'R1-04']); });
});

// The same for the plan of an objective. TE3-02 has its other rules.
const profile = sample(); profile.facts.regulated = 'no';
const faults = change => planCheck.check(parsePlan(json(objectivePlan(change)), 'plan', ID), contract(c => { c.mandate.maxPackages = 9; }), { profile }).map(f => `${f.path}: ${f.message}`);
const third = more => pack('obj-1-p3', { acceptance: [criterion('a3')], ...more });
for (const [name, change, expected] of [
  ['a package above one it needs', p => p.milestones[0].packages.reverse(), ['milestones[0].packages[0].needs[0]: obj-1-p2 stands above obj-1-p1, which it needs']],
  ['a need in a later milestone', p => { p.milestones[1].packages.push(third()); p.milestones[0].packages[0].needs = ['obj-1-p3']; }, ['milestones[0].packages[0].needs[0]: obj-1-p1 needs obj-1-p3 of the later milestone m2']],
  ['a package that waits for a whole milestone without a reason', p => p.milestones[1].packages.push(third({ waitsFor: 'm1 is finished' })), ['milestones[1].packages[0].waitsFor: obj-1-p3 waits for a whole milestone without a reason: "m1 is finished"']],
  ['the same in words', p => p.milestones[1].packages.push(third({ waitsFor: 'The first milestone' })), ['milestones[1].packages[0].waitsFor: obj-1-p3 waits for a whole milestone without a reason: "The first milestone"']],
]) test(`T3-52 plan of an objective: ${name}`, () => assert.deepEqual(faults(change), expected));

test('T3-52 plan of an objective: what stays quiet', () => {
  assert.deepEqual(faults(p => p.milestones[1].packages.push(third({ needs: ['obj-1-p1'] }))), [], 'side by side over two milestones');
  assert.deepEqual(faults(p => p.milestones[1].packages.push(third({ waitsFor: 'milestone m1 (it tests all of it at once)' }))), [], 'with a reason');
  assert.deepEqual(faults(p => p.milestones[1].packages.push(third({ waitsFor: 'a second device' }))), [], 'another condition');
});

// A new plan as a session would write it: rows as they came to mind, steps not worked out, and mentions everywhere.
const wild = m => {
  m.phases[1].packages = [['WP1.01', '', '02, 03', 'M', 'Search, after WP1.02 to 03', 'R1-03'], ['WP1.02', '', '03 (it reads the store)', 'S', 'Damage', 'R1-02'], ['WP1.03', '', '– (the first of all)', 'S', 'Store', 'R1-01']];
  m.phases[2].packages = [['WP2.01', '', '02; to finish: a second device', 'S', 'Take back', 'R2-02'], ['WP2.02', '', 'WP1.03', 'M', 'Share over WP1.03', 'R2-01']];
  m.decisions[0][3] = 'R2-02, WP2.01'; m.phases[2].packages[0][2] = '02, O1; to finish: a second device'; m.assumptions[0][2] = 'WP1.03 tests it';
};
test('T3-52 code sorts a new plan, works out the steps and gives the IDs in the build order', async () => {
  const { files, plan } = await build(wild), r = arrange(plan, { ids: true });
  assert.deepEqual([r.faults, Object.fromEntries(r.renamed)], [[], { 'WP1.03': 'WP1.01', 'WP1.01': 'WP1.03', 'WP2.02': 'WP2.01', 'WP2.01': 'WP2.02' }]);
  const now = { ...files, ...Object.fromEntries(r.texts) }, rows = f => now[f].split('\n').filter(l => /^\| WP/.test(l));
  assert.deepEqual(rows(P(1)), ['| WP1.01 | 1 | – (the first of all) | S | Store | R1-01 |', '| WP1.02 | 2 | 01 (it reads the store) | S | Damage | R1-02 |', '| WP1.03 | 3 | 01, 02 | M | Search, after WP1.02, WP1.01 | R1-03 |'].map((l, i) => i === 2 ? l.replace('01, 02', '02, 01') : l));
  assert.deepEqual(rows(P(2)), ['| WP2.01 | 1 | WP1.01 | M | Share over WP1.01 | R2-01 |', '| WP2.02 | 2 | 01, O1; to finish: a second device | S | Take back | R2-02 |']);
  const next = await read(viewOf(now), PROFILE);
  assert.deepEqual(check(next).errors.filter(e => e.code !== 'INDEX_OUTDATED'), []);
  assert.deepEqual([next.decisions[0].waits.packages, /WP1\.01 tests it/.test(now[`${SPEC}/architecture.md`])], [['WP2.02'], true]);
  assert.deepEqual([...arrange(next, { ids: true }).texts], [], 'sorted once, it stays');
});

test('T3-52 without new IDs only the place and the step change, also without a column for the step', async () => {
  const { files, plan } = await build(wild), r = arrange(plan);
  assert.deepEqual(r.renamed, []);
  const rows = t => t.split('\n').filter(l => /^\| (WP|Package)/.test(l)).map(l => l.split(' | ').slice(0, 3).join(' | '));
  assert.deepEqual(rows(r.texts.get(P(1))), ['| Package | Step | Needs', '| WP1.03 | 1 | – (the first of all)', '| WP1.02 | 2 | 03 (it reads the store)', '| WP1.01 | 3 | 02, 03']);
  const bare = f => f.replace('| Package | Step |', '| Package |').replace(/^\|---\|(?=.*\n\| WP)/m, '|').replace(/^(\| WP\S+ \|)  \|/gm, '$1');
  const without = await read(viewOf({ ...files, [P(1)]: bare(files[P(1)]) }), PROFILE);
  assert.ok(check(without).errors.some(e => /has no column "Step"/.test(e.message)));
  assert.deepEqual(rows(arrange(without).texts.get(P(1))), rows(r.texts.get(P(1))));
});

test('T3-52 a plan that cannot be sorted is said to be so', async () => {
  const { plan } = await build(m => { packs(m, 1)[0][2] = '02'; packs(m, 1)[2][2] = '09'; }), r = arrange(plan);
  assert.deepEqual([r.texts.size, r.faults], [0, ['WP1.01 needs itself over other packages (cycle)', 'WP1.03 needs WP1.09, which does not exist']]);
});

test('T3-52 what can start now, and what the others wait for', async () => {
  const { plan } = await build(), { all } = work(plan.packages), now = (...done) => { const s = startable(all, new Set(done), new Set()); return [s.free, s.held, s.next].map(l => l.map(p => p.id).sort().join(' ')); };
  assert.deepEqual(now(), ['WP1.01', '', 'WP1.02 WP1.03 WP2.01']);
  assert.deepEqual(now('WP1.01'), ['WP1.02 WP1.03 WP2.01', '', 'WP2.02'], 'a package of phase 2 starts beside those of phase 1');
  assert.deepEqual(now('WP1.01', 'WP2.01'), ['WP1.02 WP1.03', 'WP2.02', '']);
});

test('T3-52 the command gives IDs until the plan is on the target branch or the owner said yes', async t => {
  const p = await stateProject(t), m = model(), at = f => fs.readFileSync(path.join(p.cwd, f), 'utf8'); wild(m);
  p.git('checkout', '-q', '-b', 'wz/plan');
  const written = p.commit(texts(m));
  const first = await p.wz(null, 'plan', '--order');
  assert.deepEqual([first.exitCode, first.data.renamed.length, first.data.files.length], [0, 4, 4]);
  assert.deepEqual((await p.wz(null, 'plan', '--check')).errors.map(e => e.code), ['INDEX_OUTDATED']);
  p.git('checkout', '-q', '--', '.');
  // The owner accepted exactly this text, so its IDs stay from now on.
  const place = p.at('records', 'decisions', 'example-tool'); fs.mkdirSync(place, { recursive: true });
  fs.writeFileSync(path.join(place, '1.json'), JSON.stringify({ schemaVersion: 1, type: 'plan', project: 'example-tool', package: null, commit: written, class: null, decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '', at: '2026-12-26T10:00:00Z', secondsOnPage: null, details: {} }));
  const later = await p.wz(null, 'plan', '--order');
  assert.deepEqual([later.data.renamed, later.data.files, /^\| WP1\.03 \| 1 \|/m.test(at(P(1)))], [[], [P(1), P(2)], true]);
});
