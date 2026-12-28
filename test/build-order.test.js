'use strict';
// The build order of Wizzed's own plan (R3-52): each rule of core/build-order.js, asked through Tools/make-schedule.js, finds its planted fault, and a right plan stays quiet.
// The rules are tried on a small plan, so that a change of the real one does not touch this test. The rules for every product plan: T3-52.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { root, tempFolder, copyTree } = require('./helpers.js');
const schedule = require('../Tools/make-schedule.js');

const BRIEF = ['| Prerequisites | Section 1, by the column "Needs" |', '| Implementation order | Section 1, by the column "Step" |'];
const row = (id, step, needs, text, requirement) => `| ${id} | ${step} | ${needs} | S | ${text} | ${requirement} |`;
// Right, with work side by side over two phases: WP2.01 needs only WP1.01 and starts beside WP1.02.
const PLAN = {
  1: [row('WP1.01', 1, '– (the first of all)', 'Frame', 'R1-01'),
    row('WP1.02', 2, '01', 'Checks', 'R1-02'),
    row('WP1.03', 2, '01, O1', 'Reports', 'R1-03'),
    row('WP1.04', 3, 'all (it tests the whole phase, on two systems)', 'Whole phase', 'R1-04')],
  2: [row('WP2.01', 1, 'WP1.01', 'Adapter', 'R2-01'),
    row('WP2.02', 2, '01, WP1.02; to finish: O2, a second device', 'Supervisor for WP1.02', 'R2-02'),
    row('WP2.03', 2, '01', 'Skills over the frame of WP1.01', 'R2-03'),
    row('WP2.04', 3, '01 to 03', 'Review', 'R2-04')],
  3: [row('WP3.01', 1, 'every package of Phases 1 to 2 (the decision judges them), O3', 'Decision', 'R3-01')],
};
const DECISIONS = [{ id: 'O1', decided: true, packages: [] }, { id: 'O2', decided: false, packages: ['WP2.02'] }, { id: 'O3', decided: false, packages: ['WP3.01'] }];
const file = phase => `WIZZED-Spec-Phase-0${phase}-Sample.md`;

function write(folder, change = text => text) {
  fs.mkdirSync(folder, { recursive: true });
  for (const phase in PLAN) fs.writeFileSync(path.join(folder, file(phase)), change([...BRIEF, '', ...PLAN[phase]].join('\n') + '\n', +phase));
}

test('a right plan with work side by side over two phases stays quiet', t => {
  const folder = tempFolder(t);
  write(folder);
  const plan = schedule.read(folder);
  assert.deepEqual(schedule.check(plan, DECISIONS), []);
  assert.deepEqual([...plan.all.values()].map(p => `${p.id} ${p.wave}`), ['WP1.01 1', 'WP1.02 2', 'WP1.03 2', 'WP1.04 3', 'WP2.01 2', 'WP2.02 3', 'WP2.03 3', 'WP2.04 4', 'WP3.01 5']);
});

// Name, phase, what is replaced, by what, and every line that must be said: no more and no less.
const FAULTS = [
  ['a step that is too low', 1, '| WP1.02 | 2 |', '| WP1.02 | 1 |', ['WP1.02 has step 1, too low: its needs allow step 2 at the earliest']],
  ['a step that is later than needed', 2, '| WP2.04 | 3 |', '| WP2.04 | 4 |', ['WP2.04 has step 4, later than needed: step 3 is possible']],
  ['no step', 1, '| WP1.04 | 3 |', '| WP1.04 | later |', ['WP1.04 has no step']],
  ['a package above one it needs', 2, `${PLAN[2][2]}\n${PLAN[2][3]}`, `${PLAN[2][3]}\n${PLAN[2][2]}`, ['WP2.04 stands above WP2.03, which it needs', 'WP2.03 has step 2 and stands below step 3']],
  ['a need in a later phase', 1, '| 01, O1 |', '| 01, O1, WP2.01 |', ['WP1.03 needs WP2.01 of a later phase']],
  ['a need that does not exist, by number', 2, '| 01 to 03 |', '| 01 to 03, 09 |', ['WP2.04 needs WP2.09, which does not exist']],
  ['a need that does not exist, by ID', 2, '| WP1.01 |', '| WP1.01, WP1.09 |', ['WP2.01 needs WP1.09, which does not exist']],
  ['a cycle inside a phase', 1, '| 2 | 01 |', '| 2 | 01, 03 |', ['WP1.02 needs itself over other packages (cycle)', 'WP1.02 stands above WP1.03, which it needs',
    'WP1.02 has step 2, too low: its needs allow step 3 at the earliest', 'WP1.04 has step 3, too low: its needs allow step 4 at the earliest'], ['| 01, O1 |', '| 01, 02, O1 |']],
  ['a cycle over two phases', 1, '| 2 | 01 |', '| 2 | 01, WP2.02 |', ['WP1.02 needs itself over other packages (cycle)', 'WP1.02 needs WP2.02 of a later phase']],
  ['a dash without a reason', 1, '– (the first of all)', '–', ['WP1.01 names no need and gives no reason']],
  ['an empty cell', 1, '– (the first of all)', '', ['WP1.01 names no need and gives no reason']],
  ['the own phase without a reason', 1, 'all (it tests the whole phase, on two systems)', 'all', ['WP1.04 waits for a whole phase without a reason: "all"']],
  ['other phases without a reason', 3, ' (the decision judges them)', '', ['WP3.01 waits for a whole phase without a reason: "every package of Phases 1 to 2"']],
  ['one other phase without a reason', 2, '| WP1.01 |', '| WP1.01, every package of Phase 1 |', ['WP2.01 waits for a whole phase without a reason: "every package of Phase 1"']],
  ['a phase inside a condition', 2, '| WP1.01 |', '| WP1.01, Phase 1 |', ['WP2.01 has a package or a phase inside a condition: "Phase 1"']],
  ['a package inside a condition', 2, '| WP1.01 |', '| WP1.01, the end of WP1.02 |', ['WP2.01 has a package or a phase inside a condition: "the end of WP1.02"']],
  ['a package that is needed only to finish', 2, 'O2, a second device', 'O2, 03', ['WP2.02 has a package or a phase inside a condition: "03"']],
  ['"to finish" twice', 2, 'O2, a second device', 'O2; to finish: a second device', ['WP2.02 says "to finish" twice']],
  ['a package that the text uses without a need', 2, 'over the frame of WP1.01', 'over the checks of WP1.02', ['WP2.03 uses WP1.02 in its text, but does not name it as a need']],
  ['a decision that does not exist', 2, '| WP1.01 |', '| WP1.01, O9 |', ['WP2.01 waits for O9, which is no decision of the owner']],
  ['a decision that does not name the package', 2, '| WP1.01 |', '| WP1.01, O3 |', ['WP2.01 waits for O3, but the decision does not name WP2.01']],
  ['a decision that the row does not name', 3, ', O3 |', ' |', ['O3 is needed before WP3.01, but the row of WP3.01 does not say so']],
  ['a package that stands twice', 2, PLAN[2][3], `${PLAN[2][3]}\n${PLAN[2][3]}`, ['WP2.04 stands twice']],
  ['a package that is added at the end, needed by an earlier one', 2, '| 01 to 03 |', '| 01 to 03, 05 |', ['WP2.04 stands above WP2.05, which it needs', 'WP2.05 has step 2 and stands below step 3'], [PLAN[2][3].replace('01 to 03', '01 to 03, 05'), x => `${x}\n${row('WP2.05', 2, '01', 'Late', 'R2-05')}`]],
  ['a phase that waits for a phase in "Prerequisites"', 2, 'column "Needs" |', 'column "Needs"; Phase 1 |', [`${file(2)}: the line "Prerequisites" must point to the column "Needs" and must not wait for a phase`]],
  ['"Prerequisites" that do not point to the column', 2, BRIEF[0], '| Prerequisites | A second device |', [`${file(2)}: the line "Prerequisites" must point to the column "Needs" and must not wait for a phase`]],
  ['a second order in the brief', 2, 'by the column "Step"', 'by the column "Step": WP2.01 to WP2.04', [`${file(2)}: the line "Implementation order" must point to the column "Step"`]],
];

for (const [name, phase, from, to, expected, second] of FAULTS) test(`planted: ${name}`, t => {
  const folder = tempFolder(t);
  const replace = (text, [a, b]) => { assert.ok(text.includes(a), a); return text.replace(a, b); };
  write(folder, (text, n) => n === phase ? [[from, () => to], ...(second ? [second[1].call ? second : [second[0], () => second[1]]] : [])].reduce(replace, text) : text);
  assert.deepEqual(schedule.check(schedule.read(folder), DECISIONS).sort(), [...expected].sort());
});

test('planted: a decision for a package that does not exist', t => {
  const folder = tempFolder(t);
  write(folder);
  assert.deepEqual(schedule.check(schedule.read(folder), [...DECISIONS, { id: 'O4', decided: false, packages: ['WP2.09'] }]), ['O4 is needed before WP2.09, which does not exist']);
});

test('the command writes the view, finds one that is out of date, and says what can start', t => {
  const cwd = tempFolder(t), run = (...words) => { const r = spawnSync(process.execPath, ['Tools/make-schedule.js', ...words], { cwd, encoding: 'utf8' }); return [r.status, (r.stdout + r.stderr).trim()]; };
  for (const name of ['make-schedule.js', 'make-index.js']) copyTree(path.join(root, 'Tools', name), path.join(cwd, 'Tools', name));
  copyTree(path.join(root, 'core', 'build-order.js'), path.join(cwd, 'core', 'build-order.js'));
  write(path.join(cwd, 'Specification'));
  fs.mkdirSync(path.join(cwd, 'Scope'));
  fs.writeFileSync(path.join(cwd, 'Scope', 'WIZZED-Scope-Index.md'), ['**Built without a test file:** WP1.01.', '', '| O1 | First. **Decided on 1 January: yes** | Everything |', '| O2 | Second | The end of WP2.02 |', '| O3 | Third | WP3.01 |', ''].join('\n'));
  assert.deepEqual(run('--check'), [1, 'build order is OUT OF DATE: run node Tools/make-schedule.js']);
  assert.deepEqual(run(), [0, 'written: 9 packages in 5 waves']);
  assert.deepEqual(run('--check'), [0, 'build order is current']);
  fs.appendFileSync(path.join(cwd, 'BUILD_ORDER.md'), 'by hand\n');
  assert.equal(run('--check')[0], 1);

  // WP1.02 is built, because its requirement has its test; O1 is decided, so WP1.03 is free.
  fs.mkdirSync(path.join(cwd, 'test'));
  fs.writeFileSync(path.join(cwd, 'test', 'T1-02.test.js'), '');
  const starts = text => text.split('\n').filter(l => /^  WP/.test(l)).map(l => l.trim().split(/ \(| waits/)[0]);
  const [status, today] = run('now'), [ready, next] = today.split('Open next');
  assert.equal(status, 0); assert.match(today, /^2 of 9 packages are built\./);
  // The same with a test that is cut into files. A test of another requirement does not count.
  const at = name => path.join(cwd, 'test', name), again = () => /^\d+/.exec(run('now')[1])[0];
  fs.renameSync(at('T1-02.test.js'), at('T1-021.test.js')); assert.equal(again(), '1');
  fs.renameSync(at('T1-021.test.js'), at('T1-02-data.test.js')); assert.equal(again(), '2');
  fs.renameSync(at('T1-02-data.test.js'), at('T1-02.test.js'));
  assert.deepEqual([starts(ready).sort(), starts(next).sort()], [['WP1.03', 'WP2.01'], ['WP1.04', 'WP2.02', 'WP2.03']]);
  // With everything else built, the last one still waits for the owner.
  assert.match(run('now', 'WP1.03', 'WP1.04', 'WP2.01', 'WP2.02', 'WP2.03', 'WP2.04')[1], /Can start now:\n  none\n\nCan start once this is there:\n  WP3\.01 [^\n]*\n      waits for: O3$/);
});
