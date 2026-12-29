'use strict';
// R4-40: a package that leaves the contract, an active decision, an interface contract or its own goal needs a record that somebody allowed. Planted: one of each
// kind, with and without a record.
const { test } = require('node:test'), assert = require('assert');
const { branchProject, refusal, P, BRANCH, ID } = require('./objective-branch-project.js');
const { objectiveRun } = require('./objective-run-project.js');
const { pack } = require('./objective-project.js');
const deviations = require('../core/deviations.js');
const terminal = require('../core/terminal.js');
const { objectiveCommand } = require('../core/objective.js');

const DECISION = 'src/export/rows.md', REPORT = 'contracts/report.json', DECIDED = '# Rows\n\nTopic: rows\nPaths: src/export/**\n\nChosen: files\n';
const says = (inside, what) => `Deviation (${inside}): ${what}\nWhy: the old way loses rows\nEffect: the page needs one more line`;
const list = p => deviations.parse(p.show(BRANCH, deviations.fileOf(ID)), 'the records', ID).deviations.map(({ at: _, ...d }) => d);
// Somebody sits at the terminal and says yes.
function person(t, p) {
  const { required, agrees, tell } = terminal;
  Object.assign(terminal, { required() {}, agrees: async () => true, tell() {} });
  t.after(() => Object.assign(terminal, { required, agrees, tell }));
  return (card, option, reason) => objectiveCommand.run({ words: [card, option], options: { answer: true, ...(reason && { reason }) }, cwd: p.cwd });
}
const wide = { files: { [DECISION]: DECIDED, [REPORT]: '{"a":1}\n' }, agreed: c => { c.mandate.paths.push('contracts/**'); }, planned: x => { x.milestones[0].packages = [1, 2, 3, 4].map(n => pack(P(n), { touches: ['src/export/**', 'contracts/**'] })); } };
// What leaves something, who sees it, and how the message says it.
const KINDS = [
  { kind: 'contract', n: 1, files: { 'src/export/one.txt': 'one\n' }, seen: [{ kind: 'contract', ref: 'a1', what: 'two files appear' }], inside: 'contract a1', ref: 'a1', label: 'the contract a1' },
  { kind: 'decision', n: 2, files: { [DECISION]: DECIDED.replace('Chosen: files', 'Chosen: a data base') }, seen: [], inside: 'decision rows', ref: 'rows', label: 'the decision rows' },
  { kind: 'interface', n: 3, files: { [REPORT]: '{"a":2}\n' }, seen: [], inside: 'interface report', ref: 'report', label: 'the interface contract report' },
  { kind: 'goal', n: 4, files: { 'src/export/four.txt': 'four\n' }, seen: [{ kind: 'goal', ref: 'goal', what: 'it does half of it' }], inside: 'goal', ref: P(4), label: 'the goal of the package' },
];

test('T4-40 one deviation of each kind: without a record nothing is merged, with one it is, and it says who allowed it', async t => {
  const p = await branchProject(t, wide), answer = person(t, p), expected = [];
  for (const { kind, n, files, seen, inside, ref, label } of KINDS) {
    const before = p.head(), review = seen.length ? { deviations: seen } : {}, silent = await refusal(async () => p.integrate(P(n), await p.finished(n, files, { review })));
    assert.deepEqual([silent.code, silent.exitCode, p.head()], ['DEVIATION_UNRECORDED', 3, before], silent.message);
    assert.ok(silent.message.includes(`it leaves ${label}, and no record says so`), silent.message);
    assert.match(silent.errors[0].hint, /"Deviation \(<contract\|decision\|interface\|goal> <what it leaves>\): what is different", and below it "Why:" and "Effect:"/);

    const what = `different: ${kind}`, commit = await p.finished(n, files, { review, message: says(inside, what) });
    let allowedBy = 'mandate';
    if (kind === 'contract') {
      const waits = await refusal(() => p.integrate(P(n), commit)), [card] = waits.data.cards;
      assert.deepEqual([waits.code, card.about, card.blocks, p.head()], ['DEVIATION_WAITS', 'deviation', [P(n)], before]);
      assert.equal(card.question, `${P(n)} leaves the contract a1: different: contract. May it?`);
      await answer(card.id, 'allow');
      allowedBy = card.id;
    }
    assert.equal((await p.integrate(P(n), commit)).state, 'in');
    expected.push({ id: `${ID}-d${expected.length + 1}`, package: P(n), from: { kind, ref }, what, why: 'the old way loses rows', effect: 'the page needs one more line', allowedBy });
    assert.deepEqual(list(p), expected);
  }
  // The record stands in a commit of its own before the merge, so it stays if the package is taken out.
  assert.deepEqual((await p.look()).moves.slice(-2).map(m => m.kind), ['deviations', 'integrate']);
  await p.takeOut(P(4), 'it broke');
  assert.deepEqual(list(p), expected);
  assert.deepEqual(p.kinds(await p.wz(null, 'state')), [], 'no commit is unexplained');
});

test('T4-40 the owner refuses: with "another way" the work comes back, and once it is taken back the package is merged; with "stop" it stays', async t => {
  const p = await branchProject(t, wide), answer = person(t, p), files = { 'src/export/one.txt': 'one\n' }, message = says('contract a1', 'two files'), before = p.head();
  const card = async commit => (await refusal(() => p.integrate(P(1), commit))).data.cards[0].id, first = await p.finished(1, files, { message });
  await answer(await card(first), 'another-way', 'One file is enough');
  let e = await refusal(() => p.integrate(P(1), first));
  assert.deepEqual([e.code, e.data.leave, p.head()], ['DEVIATION_REFUSED', false, before]);
  assert.match(e.message, /you refused that it leaves the contract a1: One file is enough/);
  assert.equal((await p.integrate(P(1), await p.finished(1, files, { message: `${message}\n\nDeviation (contract a1): taken back` }))).state, 'in');
  assert.throws(() => list(p), 'nothing was recorded');

  const second = await p.finished(2, { 'src/export/two.txt': 'two\n' }, { message: says('contract a2', 'no numbers') });
  await answer((await refusal(() => p.integrate(P(2), second))).data.cards[0].id, 'stop');
  e = await refusal(() => p.integrate(P(2), second));
  assert.deepEqual([e.code, e.data.leave], ['DEVIATION_REFUSED', true]);
});

test('T4-40 what a message must say, and which line counts', () => {
  const read = (...messages) => deviations.read(messages, P(1));
  assert.deepEqual(read(`Work\n\n${says('goal', 'half of it')}\n  and one more word\nCo-Authored-By: x`).said, [{ kind: 'goal', ref: P(1), what: 'half of it', why: 'the old way loses rows', effect: 'the page needs one more line and one more word' }]);
  assert.match(read('Deviation (contract a1): other').faults.join(), /^the deviation from the contract a1 lacks "Why:" and "Effect:"$/);
  assert.match(read(says('contract', 'other')).faults.join(), /lacks what it leaves, in the brackets/);
  assert.match(read(says('wish a1', 'other')).faults.join(), /names none of: contract, decision, interface, goal/);
  assert.deepEqual(read(says('contract a1', 'first'), says('contract A1', 'second')).said.map(d => d.what), ['second']);
  assert.deepEqual(read(says('contract a1', 'first'), 'Deviation (contract a1): taken back'), { said: [], faults: [] });
  assert.deepEqual(read('Deviation: the plan is wrong'), { said: [], faults: [] }, 'without brackets it is the word of F5');
});

test('T4-40 who may allow it', () => {
  const contract = { mandate: { paths: ['src/**'] } }, decided = [{ topic: 'rows', file: 'src/rows.md' }, { topic: 'names', file: 'docs/names.md' }], who = (kind, ref) => deviations.authority({ kind, ref }, contract, decided);
  assert.deepEqual([who('contract', 'a1'), who('goal', 'x'), who('decision', 'rows'), who('decision', 'rows.md'), who('decision', 'names'), who('decision', 'unknown'), who('interface', 'report')], ['the owner', 'mandate', 'mandate', 'mandate', 'the owner', 'the owner', 'the owner']);
  assert.equal(deviations.authority({ kind: 'interface', ref: 'report' }, { mandate: { paths: ['contracts/**'] } }, []), 'mandate');
  // A package that names the file in its plan does not leave it.
  const seen = touches => deviations.seen({ touches }, ['src/rows.md', REPORT], [REPORT], [{ ...decided[0], status: 'active' }]).map(d => d.kind);
  assert.deepEqual([seen(['**']), seen(['src/rows.md', REPORT])], [['interface', 'decision'], []]);
});

test('T4-40 the loop sends a package back for a missing record, and merges it with one', async t => {
  const p = await objectiveRun(t, { list: [{}], files: { [DECISION]: DECIDED }, work: [{ files: { [DECISION]: DECIDED.replace('files', 'a data base') } }, { files: { 'src/export/x.txt': 'x\n' }, message: `Say it\n\n${says('decision rows', 'a data base')}` }] });
  const r = p.ok(await p.loop());
  assert.deepEqual([r.data.integrated, p.agent.seen('session').length], [[P(1)], 2], r.text);
  assert.match(p.agent.seen('session')[1].input, /it leaves the decision rows, and no record says so/);
  assert.match(p.show(deviations.fileOf(ID)), /"allowedBy": "mandate"/);
});
