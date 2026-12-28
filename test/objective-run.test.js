'use strict';
// Spec 03, section 6: wz run --objective builds one package after the other, merges each, repairs what was taken out, and ends when nothing can start.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { objectiveRun, P, BRANCH, ID, NAME } = require('./objective-run-project.js');
const { json, PLAN } = require('./objective-project.js');
const objective = require('../core/objective-branch.js');
const { diagnosis, shell } = require('./failures.js');
const { runObjective, shareOf } = require('../core/objective-run.js');

const file = (name, text = `${name}\n`) => ({ files: { [`src/export/${name}.txt`]: text } });
const is = (r, exitCode, code, message = /./) => { assert.deepEqual([r.exitCode, r.errors[0]?.code], [exitCode, code], JSON.stringify(r.errors)); assert.match(r.errors[0].message, message); };

test('objective: a chain of packages is built and merged one after the other, with one question', async t => {
  const p = await objectiveRun(t, { list: [{}, { needs: [P(1)] }, { needs: [P(2)] }], work: ['one', 'two', 'three'].map(n => file(n)) });
  p.person.says = false;
  is(await p.loop(), 3, 'NOT_AGREED');
  assert.equal(p.git('for-each-ref', `refs/heads/${BRANCH}`), '', 'without a yes nothing begins');
  p.person.says = true;
  const r = p.ok(await p.loop());
  assert.deepEqual([r.data.state, r.data.done, r.data.of, r.data.integrated], ['waiting', 3, 3, [P(1), P(2), P(3)]]);
  assert.equal(p.show('src/export/three.txt'), 'three');
  assert.equal(p.remoteHead(BRANCH), p.head(), 'the branch of the objective is pushed');
  assert.equal(p.git('rev-parse', 'main'), p.git('rev-parse', 'origin/main'), 'the target branch did not move');
  assert.match(p.agent.seen('session')[1].input, new RegExp(`^Build the work package ${P(2)}`));
  assert.match(r.text, /You decide about m1: wz objective --page obj-1/);
  // Once more: nothing is left to do, and nothing begins.
  p.ok(await p.loop());
  assert.equal(p.agent.seen('session').length, 3);
});

test('objective: a package that fails together with another is taken out, its cause is found, and it is repaired', async t => {
  const diagnose = [diagnosis({ cause: 'One text says RIGHT and the other LEFT', path: 'src/export/two.txt', command: 'node unit', evidence: 'left and right do not fit', approach: 'Say neither' }, shell('node unit', 'left and right do not fit\n'))];
  const p = await objectiveRun(t, { work: [file('one', 'LEFT\n'), file('two', 'RIGHT\n'), file('two', 'both\n')], agent: { diagnose } });
  await p.start();
  for (const n of [1, 2]) assert.match(p.ok(await p.run(P(n))).text, /ready for wz\/obj\/obj-1/);
  const r = p.ok(await p.loop());
  assert.deepEqual([r.data.done, r.data.integrated], [2, [P(1), P(2)]]);
  assert.equal(p.show('src/export/two.txt'), 'both');
  assert.deepEqual((await p.look()).moves.map(m => m.kind), ['start', 'integrate', 'integrate', 'take-out', 'integrate']);
  const kinds = p.agent.seen().filter(s => s.kind !== 'usage').map(s => s.kind);
  assert.deepEqual(kinds.slice(4), ['diagnose', 'session', 'review', 'accept'], 'the diagnosis comes before the repair, and the last look at the milestone after it');
  assert.match(p.agent.seen('session')[2].input, /Say neither/);
});

test('objective: a package that does not fit any more is joined by a session', async t => {
  const p = await objectiveRun(t, { work: [file('base', 'one\n'), file('base', 'two\n'), file('base', 'one and two\n')] });
  await p.start();
  for (const n of [1, 2]) p.ok(await p.run(P(n)));
  const r = p.ok(await p.loop());
  assert.deepEqual([r.data.done, p.show('src/export/base.txt')], [2, 'one and two']);
  assert.equal(p.agent.seen('diagnose').length, 0);
});

test('objective: a package that only the owner can help stops alone, and the others go on', async t => {
  const p = await objectiveRun(t, { list: [{}, { needs: [P(1)] }, {}], work: [{ ...file('one'), message: 'Work\n\nNeeds the owner (account: the mail service): an account' }, file('three')] });
  const r = await p.loop();
  is(r, 3, 'NEEDS_OWNER', /an account/);
  assert.deepEqual([r.data.integrated, r.data.stopped.map(s => s.package), r.data.endedBy], [[P(3)], [P(1)], null]);
  const next = p.ok(await p.wz(null, 'next'));
  assert.equal(next.data.next, null, 'and it is not offered again by itself');
  assert.deepEqual(next.data.waiting.map(w => [w.package, w.state]), [[P(1), 'stopped'], [P(2), 'waiting']]);
});

test('objective: a stop of the owner ends the loop, and the next one goes on', async t => {
  const p = await objectiveRun(t, { work: [{ ...file('one'), halt: true }, file('one'), file('two')] });
  const r = await p.loop();
  is(r, 3, 'STOPPED');
  assert.deepEqual([r.data.endedBy, r.data.integrated], ['STOPPED', []]);
  assert.equal(p.ok(await p.loop()).data.done, 2);
});

test('objective: the target branch comes in at the end of a milestone', async t => {
  const p = await objectiveRun(t, { work: [file('one'), file('two')] });
  await p.start();
  p.commit({ 'other.txt': 'from main\n' }); p.git('push', '-q', 'origin', 'main');
  p.ok(await p.loop());
  assert.equal(p.show('other.txt'), 'from main');
  assert.deepEqual((await p.look()).moves.map(m => m.kind), ['start', 'integrate', 'integrate', 'refresh']);
});

test('objective: the target branch comes in before a package that needs something from there', async t => {
  const p = await objectiveRun(t, { packages: { 'p-1': {} }, list: [{ needs: ['p-1'] }], work: [{ files: { 'p-1/a.txt': 'one\n' } }, file('one')] });
  await p.start();
  p.ok(await p.run('p-1'));
  const tip = p.git('for-each-ref', '--format=%(objectname)', 'refs/heads/wz/p-1/');
  fs.writeFileSync(path.join(p.at('records', 'decisions', NAME), '2.json'), json({ schemaVersion: 1, type: 'change', project: NAME, package: 'p-1', commit: tip, class: 'ordinary', decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '', at: new Date().toISOString(), secondsOnPage: 40, details: {} }));
  p.git('merge', '-q', '--no-ff', '-m', 'Merge p-1', tip); p.git('push', '-q', 'origin', 'main');
  assert.equal(p.ok(await p.loop()).data.done, 1);
  assert.deepEqual((await p.look()).moves.map(m => m.kind), ['start', 'refresh', 'integrate']);
  assert.equal(p.show('p-1/a.txt'), 'one');
});

test('objective: a conflict that no package may solve ends the loop', async t => {
  const p = await objectiveRun(t, { work: [file('one'), file('two')] });
  await p.start();
  const own = JSON.parse(p.show(PLAN)), old = JSON.parse(p.show(PLAN));
  own.revision = 2; own.milestones[0].title = 'Ours'; own.changes.push({ revision: 2, at: '2026-12-27T10:00:00Z', what: 'a word', why: 'clearer' });
  await p.as(at => objective.savePlan(at, ID, own, 'x'));
  old.milestones[0].title = 'Theirs';
  p.commit({ [PLAN]: json(old) }, 'The plan, changed by hand'); p.git('push', '-q', 'origin', 'main');
  const r = await p.loop();
  is(r, 3, 'CONFLICT_UNPLANNED', /outside the mandate/);
  assert.equal(r.data.endedBy, 'CONFLICT_UNPLANNED');
});

test('objective: a step that changes nothing is not done twice, and a remote repository that does not answer stops nothing', async t => {
  const p = await objectiveRun(t);
  p.git('remote', 'set-url', 'origin', path.join(p.home, 'not-there.git'));
  let calls = 0;
  const r = await runObjective(p.cwd, ID, async () => { calls++; return { exitCode: 0, errors: [], warnings: [], text: '' }; });
  assert.deepEqual([calls, r.data.stopped.map(s => [s.package, s.code])], [2, [[P(1), 'NO_PROGRESS'], [P(2), 'NO_PROGRESS']]]);
  assert.deepEqual(r.warnings.map(w => w.code), ['PUSH_LATER']);
});

test('objective: the share of the mandate, and what is wrong use', async t => {
  const p = await objectiveRun(t, { agreed: c => { c.mandate.budget.weeklySharePercent = 0; } });
  is(await p.loop(), 6, 'MANDATE_USED', /allows 0 %/);
  is(await p.wz(null, 'run', '--objective', 'obj-9', '--watch'), 2, 'NO_OBJECTIVE');
  is(await p.wz(null, 'run', P(1), '--objective', 'obj-1', '--watch'), 2, 'WRONG_USE');
  assert.equal(p.agent.seen('session').length, 0);

  const entry = (name, budget, at = new Date().toISOString()) => ({ action: 'session-start', phase: 'result', package: name, at, result: budget && { budget } }), of = (used, reserved = 2) => ({ used: used === null ? null : { five: 9, week: used }, reserved: { five: 9, week: reserved } });
  const journals = [{ entries: [entry('a', of(1.5)), entry('a', of(null)), entry('b', of(7)), entry('a', of(4), '2020-01-01T00:00:00Z'), entry('a', null)] }];
  assert.equal(shareOf(journals, new Set(['a'])), 3.5, 'what was not measured counts with its reserve; others and older sessions do not count');
});
