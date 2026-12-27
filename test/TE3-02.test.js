'use strict';
// E3-02: code refuses a plan with a cycle, an uncovered acceptance item, a path outside the mandate, or a package above size M.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root } = require('./helpers.js');
const { check, cycle } = require('../core/plan-check.js');
const { parseContract, parsePlan } = require('../core/objectives.js');
const sample = require('./sample-profile.js');
const { objectiveProject, contract, plan, pack, criterion, goals, json, ID, CONTRACT, PLAN, GOALS } = require('./objective-project.js');

const profile = change => { const p = sample(); p.facts.regulated = 'no'; change?.(p); return p; };
const faults = (change, { more, agreed, ...given } = {}) => check(parsePlan(json(plan(change)), 'plan', ID), contract(agreed), { profile: profile(more), ...given }).map(f => `${f.path}: ${f.message}`);
const first = p => p.milestones[0].packages[0], second = p => p.milestones[0].packages[1];

test('TE3-02 a valid plan', () => assert.deepEqual(faults(), []));

const elsewhere = new Map([['p-9', { place: '.wizzed/packages/p-9.json', needs: ['obj-1-p2'] }], ['p-8', { place: 'the plan of obj-2', needs: [] }]]);
const planted = [
  ['a cycle', p => { first(p).needs = ['obj-1-p2']; }, 'milestones: packages need each other in a circle: obj-1-p1 → obj-1-p2 → obj-1-p1'],
  ['a package that needs itself', p => { first(p).needs = ['obj-1-p1']; }, 'milestones: packages need each other in a circle: obj-1-p1 → obj-1-p1'],
  ['a cycle through a package outside the plan', p => { first(p).needs = ['p-9']; }, /^milestones: packages need each other in a circle: .*p-9/, { elsewhere }],
  ['an item that no milestone covers', p => { p.milestones.pop(); }, 'milestones: no milestone covers the acceptance item "a3"'],
  ['an item without a package in a milestone that is planned in full', p => { p.milestones[1].detail = 'full'; }, 'milestones[1].packages: no package has a criterion "a3", so nobody works on this acceptance item'],
  ['an item that the contract does not have', p => { p.milestones[1].covers.push('a9'); }, 'milestones[1].covers[1]: the contract has no acceptance item "a9"'],
  ['a path outside the mandate', p => { first(p).touches.push('src/other.js'); }, 'milestones[0].packages[0]: obj-1-p1 is outside the mandate: "src/other.js" is not inside the paths of the mandate ("src/export/**", "test/**")'],
  ['a pattern that is wider than the mandate', p => { first(p).touches = ['src/**']; }, /"src\/\*\*" is not inside the paths/],
  ['no paths at all', p => { first(p).touches = []; }, /it names no paths/],
  ['a class above the mandate', p => { first(p).class = 'protected'; }, /it is protected, and the mandate allows at most careful$/],
  ['a package above size M', p => { first(p).size = 'L'; }, 'milestones[0].packages[0].size: obj-1-p1 is larger than M. Split it'],
  ['six packages in a milestone', p => { for (let i = 3; i < 7; i++) p.milestones[0].packages.push(pack(`obj-1-p${i}`)); }, 'milestones[0].packages: has 6 packages, at most 5 are allowed'],
  ['more packages than the mandate allows', () => {}, 'milestones: there are 2 packages, and the mandate allows 1', { agreed: c => { c.mandate.maxPackages = 1; } }],
  ['one ID for two packages of the plan', p => { p.milestones[1].packages.push(pack('obj-1-p1')); }, 'milestones[1].packages[0].id: "obj-1-p1" is already used in this plan'],
  ['an ID that another package of the project has', p => { p.milestones[1].packages.push(pack('p-8')); }, 'milestones[1].packages[0].id: "p-8" is already used: the plan of obj-2', { elsewhere }],
  ['one ID for two milestones', p => { p.milestones[1].id = 'm1'; }, 'milestones[1].id: "m1" is already used'],
  ['one ID for two criteria', p => { first(p).acceptance.push(criterion('a1')); }, 'milestones[0].packages[0].acceptance[1].id: "a1" is already used'],
  ['a need that does not exist', p => { first(p).needs = ['p-7']; }, 'milestones[0].packages[0].needs[0]: there is no package "p-7"'],
  ['a component that does not exist', p => { first(p).component = 'server'; }, 'milestones[0].packages[0].component: the profile has no component "server"'],
  ['an interface contract that nobody makes', p => { first(p).interfaces = ['report']; }, 'milestones[0].packages[0].interfaces[0]: there is no contracts/report.json, and no package names it in "touches"'],
  ['a side that is planned before its interface contract', p => { first(p).interfaces = ['report']; second(p).touches.push('contracts/report.json'); },
    'milestones[0].packages[0].interfaces[0]: contracts/report.json comes from obj-1-p2, so obj-1-p1 must need it', { agreed: c => { c.mandate.paths.push('contracts/**'); } }],
];
for (const [name, change, expected, given] of planted) test(`TE3-02 ${name}`, () => {
  const found = faults(change, given);
  assert.equal(found.length, 1, found.join('\n'));
  if (typeof expected === 'string') assert.equal(found[0], expected); else assert.match(found[0], expected);
});

test('TE3-02 what is allowed', () => {
  assert.deepEqual(faults(p => { first(p).needs = ['p-8']; }, { elsewhere }), [], 'a need outside the plan');
  assert.deepEqual(faults(p => { first(p).interfaces = ['report']; }, { interfaces: ['report'] }), [], 'an interface contract that exists');
  assert.deepEqual(faults(p => { first(p).touches.push('contracts/report.json'); first(p).interfaces = ['report']; second(p).interfaces = ['report']; }, { agreed: c => { c.mandate.paths.push('contracts/**'); } }), [], 'one that comes first');
  assert.equal(cycle(new Map([['a', ['b', 'c']], ['b', ['d']], ['c', ['d']], ['d', []]])), null, 'two ways to the same package');
});

test('TE3-02 a low estimate opens no protected area', () => {
  const wide = { agreed: c => { c.mandate.paths = ['**']; } }, touch = (...paths) => p => { first(p).touches = paths; };
  for (const file of ['wizzed.json', '.wizzed/goals.json', '.github/workflows/x.yml', 'migrations/1.txt', 'a/AGENTS.md']) assert.match(faults(touch(file), wide)[0], /it is protected, although the plan says ordinary \(/, file);
  assert.match(faults(touch('pay/**'), { ...wide, more: p => { p.facts.money = 'yes'; p.factPaths.money = ['pay/**']; } })[0], /facts\.money is yes/);
  assert.match(faults(() => {}, { agreed: c => { c.mandate.maxClass = 'ordinary'; }, more: p => { p.facts.money = 'unknown'; } })[0], /it is careful, although the plan says ordinary \(facts\.money is unknown/);
  // With a yes for exactly these paths.
  const named = { agreed: c => { Object.assign(c.mandate, { paths: ['**'], maxClass: 'protected', protectedPaths: ['migrations/**'] }); } };
  assert.deepEqual(faults(touch('migrations/1.txt', 'src/a.js'), named), []);
  assert.match(faults(touch('migrations/1.txt', '.github/x.yml'), named)[0], /"\.github\/x\.yml" is protected, but not among protectedPaths/);
  assert.match(faults(p => { first(p).class = 'protected'; }, named)[0], /none of its paths lies inside protectedPaths/);
});

test('TE3-02 the example of the specification is a valid plan for its contract', () => {
  const text = fs.readFileSync(path.join(root, 'docs', 'reference', 'format-examples.md'), 'utf8');
  const example = section => text.split(`\n### ${section} `)[1].match(/```json\n([\s\S]*?)```/)[1].replace('<sha>', 'a'.repeat(40));
  assert.deepEqual(check(parsePlan(example('3.2'), 'plan', 'obj-004'), parseContract(example('3.1'), 'contract', 'obj-004'), { profile: profile() }), []);
});

test('TE3-02 the command names every fault, and changes nothing', async t => {
  const p = await objectiveProject(t, { packages: { 'p-1': {} } });
  const agreed = p.commit({ [GOALS]: json(goals), [CONTRACT]: json(contract()) });
  p.decide(agreed);
  assert.deepEqual((await p.check(ID)).warnings.map(w => w.code), ['NO_PLAN']);
  // The plan lies on the branch of the objective, and is found there.
  p.onBranch(`wz/obj/${ID}`, { [PLAN]: json(plan(x => { x.contractCommit = agreed; })) });
  const good = await p.check(ID);
  assert.deepEqual([good.exitCode, good.warnings], [0, []]);
  // A draft in the worktree counts before it.
  p.write({ [PLAN]: json(plan(x => { first(x).size = 'L'; second(x).id = 'p-1'; })) });
  const before = p.git('status', '--porcelain'), bad = await p.check();
  assert.equal(bad.exitCode, 1);
  assert.deepEqual(bad.errors.map(e => e.code), ['PLAN_REFUSED', 'PLAN_REFUSED']);
  assert.match(bad.errors.map(e => e.message).join('\n'), /larger than M[\s\S]*"p-1" is already used: \.wizzed\/packages\/p-1\.json/);
  assert.deepEqual(bad.warnings.map(w => w.code), ['PLAN_OUTDATED']);
  assert.equal(p.git('status', '--porcelain'), before);
  assert.equal((await p.wz(null, 'objective', '--check', 'obj-9')).errors[0].code, 'NO_OBJECTIVE');
  assert.equal((await p.wz(null, 'objective')).errors[0].code, 'WRONG_USE');
});
