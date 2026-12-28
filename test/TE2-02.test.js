'use strict';
// E2-02: each failure gets the class and the response of Spec 02, section 4.1. F4 stands in TE2-03 and TE2-04.
const { test } = require('node:test'), assert = require('assert');
const failure = require('../core/failure.js');
const { runProject } = require('./run-project.js');
const { LIMIT, SERVICE, diagnosis, codes, counted, failures } = require('./failures.js');

const PAUSES = [...failure.PAUSES.each];
test.beforeEach(() => { failure.PAUSES.each = [1]; });
test.after(() => { failure.PAUSES.each = PAUSES; });

test('TE2-02 the table: what follows from each failure, and when it ends', () => {
  const next = (past, more, run) => failure.answer(past, more, run).do, F3 = print => ({ class: 'F3', prints: [print] }), F2 = { class: 'F2' }, F1 = { class: 'F1', run: 'r' };
  assert.deepEqual(PAUSES.map(ms => ms / 60_000), [1, 2, 4, 8, 16, 32], 'growing pauses');
  assert.deepEqual([next([], F3('a')), next([F3('a')], F3('b')), next([F3('a'), F3('b')], F3('c')), next([F3('a')], F3('a'))], ['repair', 'repair', 'diagnose', 'diagnose']);
  assert.deepEqual([next([], F2), next([F2], F2), next([F2, F2], F2)], ['session', 'session', 'stop']);
  assert.deepEqual([next(Array(5).fill(F1), F1, 'r'), next(Array(6).fill(F1), F1, 'r'), next(Array(6).fill(F1), F1, 'other'), next([...Array(6).fill(F1), F2], F1, 'r')], ['wait', 'stop', 'wait', 'wait']);
  assert.equal(next([...Array(6).fill(F1)], F3('a')), 'repair', 'a wait is no attempt');
  const diagnosed = [F3('a'), F3('a'), { class: 'F4', diagnosis: {} }];
  assert.deepEqual([next(diagnosed, F3('new')), next(diagnosed, F2), next([...diagnosed, F2], F2), next(diagnosed, F1, 'r')], ['stop', 'session', 'stop', 'wait'], 'one more build after a diagnosis');
});

test('TE2-02 F1: the limit of the plan, a service that fails and an unreadable usage are waited out and count as no attempt', async t => {
  const p = await runProject(t, { work: [{ say: [LIMIT], crash: true }, { say: [SERVICE], crash: true }, { own: true }], agent: { usage: [10, 10, { text: '', exit: 1 }, 10] } }), r = p.ok(await p.run());
  assert.deepEqual([r.data.state, counted(p), await failures(p)], ['finished', [3, 1, 0], ['F1 wait', 'F1 wait', 'F1 wait']]);
  assert.match(p.asked.join('\n'), /limit of the plan is reached\. Waiting 0 minutes/);
});

test('TE2-02 F1: after six waits the run ends, and the next one begins to count anew', async t => {
  const p = await runProject(t, { work: [{ say: [LIMIT], crash: true }] }), r = await p.run();
  assert.deepEqual([codes(r), r.data.next, counted(p)[0]], [[6, ['SESSION_NOT_FINISHED']], 'session', 7]);
  p.does({ own: true });
  assert.equal(p.ok(await p.run()).data.state, 'finished');
});

test('TE2-02 F2: a session that crashes gets a successor with a handoff, twice', async t => {
  const p = await runProject(t, { work: [{ files: { 'p-1/half.txt': 'half\n' }, message: 'Half\n\nTrap: mind the gap', crash: true }, { crash: true }, { own: true }] }), r = p.ok(await p.run());
  assert.deepEqual([r.data.state, counted(p), await failures(p)], ['finished', [3, 1, 0], ['F2 session', 'F2 session']]);
  assert.match(p.agent.seen('session')[1].input, /mind the gap[\s\S]*did not finish|did not finish[\s\S]*mind the gap/);
  assert.equal(p.git('show', `${r.data.commit}:p-1/half.txt`), 'half', 'the last commit was kept');
});

test('TE2-02 F2: the third session that crashes stops the package until its file changes', async t => {
  const p = await runProject(t, { work: [{ own: true, crash: true }] });
  assert.deepEqual([codes(await p.run()), counted(p)], [[5, ['SESSION_NOT_FINISHED', 'LIMITS_USED_UP']], [3, 0, 0]]);
  assert.deepEqual(codes(await p.run()), [4, ['LIMITS_USED_UP']]);
  p.commit(p.packageFiles({ 'p-1': { goal: 'Smaller' } }), 'smaller'); p.git('push', '-q', 'origin', 'main'); p.does({ own: true });
  assert.equal(p.ok(await p.run()).data.state, 'finished');
});

test('TE2-02 F1 and F2 count for a session that reviews, too, and the final check does not run again', async t => {
  const p = await runProject(t, { agent: { review: [{ answer: '', events: [], crash: [LIMIT] }, { crash: [] }, {}] } }), r = p.ok(await p.run());
  assert.deepEqual([r.data.state, counted(p), await failures(p)], ['finished', [1, 3, 0], ['F1 wait', 'F2 session']]);
  assert.equal((await p.entries()).filter(e => e.action === 'check' && e.phase === 'intent' && e.key.startsWith('final@')).length, 1);
});

test('TE2-02 F3: a finding of the review goes to a repair session word for word', async t => {
  const finding = { severity: 'major', path: 'p-1/a.txt', line: 1, claim: 'The word is wrong', why: 'It says one', suggestion: 'two' };
  const review = findings => ({ answer: { asOrdered: 'Yes.', wellBuilt: 'Yes.', findings, notChecked: [], acceptance: [{ id: 'a1', visible: false, met: 'yes', why: 'the check passed' }] } });
  const p = await runProject(t, { work: [{ files: { 'p-1/a.txt': 'one\n' } }, { files: { 'p-1/a.txt': 'two\n' } }], agent: { review: [review([finding]), review([])] } }), r = p.ok(await p.run());
  assert.deepEqual([r.data.state, counted(p), await failures(p)], ['finished', [2, 2, 0], ['F3 repair']]);
  assert.match(p.agent.seen('session')[1].input, /Finding, major, p-1\/a\.txt:1: The word is wrong\. It says one \[reported; review/);
});

test('TE2-02 a used-up budget is no failure: the run stops before the review, nothing is counted, and the next run only reviews', async t => {
  const p = await runProject(t, { agent: { usage: [10, 10, 85] } }), r = await p.run();
  assert.deepEqual([codes(r), r.data.next, counted(p), await failures(p)], [[6, ['BUDGET_USED']], 'check', [1, 0, 0], []]);
  p.be({ usage: 10 });
  assert.deepEqual([p.ok(await p.run()).data.state, counted(p)], ['finished', [1, 1, 0]]);
  assert.deepEqual(failure.classOf({ outcome: 'stopped', ended: 'stopped', overBudget: true }), {}, 'also if it ends a session that reviews or diagnoses');
});

test('TE2-02 F5 and F6: what only the plan or the owner can change stops the run and is named', async t => {
  const p = await runProject(t, { packages: { 'p-1': {}, 'p-2': {}, 'p-3': { touches: ['p-3/**', '*.json', 'p-3/package.json'] }, 'p-4': { touches: ['p-4/**'] }, 'p-5': {}, 'p-6': { touches: ['p-6/**', 'p-6/a/package.json'] } }, work: [{ own: true, message: 'Work\n\nDeviation: the goal contradicts itself' }] });
  const five = await p.run();
  assert.deepEqual([codes(five), five.data.push], [[3, ['PLAN_FAULT']], null]);
  assert.match(five.errors[0].message, /the goal contradicts itself/);
  p.does({ own: true, message: 'Work\n\nNeeds the owner: an account for the mail service' });
  const six = await p.run('p-2');
  assert.deepEqual([codes(six), /an account for the mail service/.test(six.errors[0].message)], [[3, ['NEEDS_OWNER']], true]);
  p.does({ files: { 'p-3/package.json': '{ "dependencies": {} }\n' } });
  assert.equal(p.ok(await p.run('p-3')).data.state, 'finished', 'the package names the file itself');
  p.does({ files: { 'p-4/package.json': '{ "dependencies": {} }\n' } });
  assert.deepEqual(codes(await p.run('p-4')), [3, ['NEW_DEPENDENCY']]);
  p.does({ files: { 'p-5/package.json': '{ "scripts": { "x": "y" } }\n' } });
  assert.equal(p.ok(await p.run('p-5')).data.state, 'finished', 'no part and no tool is named there');
  p.does({ files: { 'p-6/b/package.json': '{ "dependencies": { "x": "1.0.0" } }\n' } });
  assert.deepEqual(codes(await p.run('p-6')), [3, ['NEW_DEPENDENCY']], 'the name counts only for the place that the package names');
  assert.equal(counted(p)[0], 6, 'none was tried again');
});

test('TE2-02 F5: a diagnosis that finds the fault in the package stops the run', async t => {
  const p = await runProject(t, { packages: { 'p-1': { touches: ['**'] } }, work: [{ files: { 'broken-1': 'x', 'p-1/a.txt': 'a' } }, { files: { 'p-1/a.txt': 'b' } }], agent: { diagnose: [diagnosis({ planFault: true })] } });
  assert.deepEqual([codes(await p.run()), counted(p)], [[3, ['PLAN_FAULT']], [2, 0, 1]]);
});
