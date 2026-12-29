'use strict';
// R8-26: a judge from outside. Somebody who did not plan, build or review says whether a reasonable client would accept the product; the judge's word is
// recorded with reasons. And the marks of the exam, fixed before the build (Spec 08, sections 3.3 and 10.1).
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { examProject, NAME } = require('./exam-project.js');
const { startWz, git, tempFolder } = require('./helpers.js');
const adapters = require('../core/adapters.js');
const coordination = require('../core/coordination.js');
const { home } = require('../core/config.js');
const journal = require('../core/journal.js');
const { exam: { lines: LINES } } = require('../schema/defaults.json');

const PERSON = ['-r', path.join(__dirname, 'person.js')], PLAIN = LINES.filter(l => !['hidden', 'judge', 'interventions'].includes(l.id)).map(l => l.id);
const line = (r, id) => r.data.run.results.find(x => x.line === id) ?? null, good = id => { const l = LINES.find(x => x.id === id); return { line: id, value: l.value, source: 'counted by hand' }; };
const delivered = async (t, options, prepare = () => {}) => { const p = examProject(t, options); prepare(p); await p.begun(); p.commit('hours.txt', '9 to 5'); await p.examine(); return p; };
const built = (agent, step = 'build') => journal.append({ project: NAME }, { action: 'session-start', key: `s-${step}`, phase: 'result', result: { agent, step }, exitCode: 0 });

// The agent of this device built, and there is another one whose maker is another.
async function twoMakers(t, p, id = 'second', vendor = 'other') {
  const [own] = adapters.list(), two = { ...own, id, manifest: { ...own.manifest, vendor } };
  t.mock.method(adapters, 'list', () => [own, two]); t.mock.method(adapters, 'versionOf', async () => ({ version: '1.0.0', state: 'tested' }));
  await built(own.id);
  return { own, two };
}
const YES = { settings: { projects: [{ project: NAME, path: 'x', secondVendor: true }] } };

test('T8-26 a product with an unmet wish passes all own tests and the hidden ones; the judge from outside sees it, and the exam is failed', async t => {
  const p = await delivered(t, YES), wish = 'A greeting would be nice.';
  p.commit('docs/handover/start.md', 'Start here'); // Not in the product as it was delivered.
  const { two } = await twoMakers(t, p);
  p.asked.length = 0; p.says.judge = () => ({ accepts: false, reasons: 'There is no greeting', missing: [wish] });
  const r = await p.second();
  assert.deepEqual([r.data.run.state, r.exitCode, line(r, 'hidden').holds, line(r, 'judge').holds], ['failed', 1, 'yes', 'no']);
  assert.deepEqual([r.data.run.judge.name, r.data.run.judge.kind, r.data.run.judge.reasons], [two.id, 'agent', `There is no greeting. Missing: ${wish}`]);
  const [s] = p.asked;
  assert.ok(s.task.includes('It shows the opening hours') && s.task.includes('There is no handover') && s.rights === 'use');
  assert.ok(!s.task.includes('wzx') && !s.task.includes('test-1') && !s.files.some(f => f.startsWith('.wizzed') || f.startsWith('.git/')), 'neither tests nor plan');
  await assert.rejects(p.second(), { code: 'EXAM_DECIDED' });
});

test('T8-26 the maker that built does not judge itself, nor does anybody without the owner\'s yes, nor if nobody knows who built', async t => {
  const p = await delivered(t, YES);
  await assert.rejects(p.second(), e => e.code === 'NO_JUDGE' && /which agent built/.test(e.message));
  const { two } = await twoMakers(t, p, 'second', adapters.list()[0].manifest.vendor);
  await assert.rejects(p.second(), { code: 'NO_JUDGE' });
  t.mock.restoreAll(); const other = await twoMakers(t, p); await built(other.two.id, 'review');
  await assert.rejects(p.second(), { code: 'NO_JUDGE' }, `${two.id} took part`);
  const q = await delivered(t, {}); await twoMakers(t, q);
  await assert.rejects(q.second(), { code: 'NO_JUDGE' });
  assert.equal((await q.status('d1')).data.runs[0].state, 'open', 'without a judge the step stays open');
});

test('T8-26 a person: whoever took part is refused, and the word needs reasons, a terminal and a yes', async t => {
  const p = await delivered(t, { plan: { builders: ['B. Planner'] } });
  p.git = (...w) => git(p.cwd, ...w);
  const author = p.git('log', '-1', '--format=%an').trim(), mail = p.git('log', '-1', '--format=%ae').trim();
  p.commit('x.txt', 'x', 'More\n\nCo-Authored-By: C. Helper <helper@example.com>');
  for (const name of [author, mail.toUpperCase(), 'b. planner', ' C. Helper ', 'helper@example.com']) await assert.rejects(p.person(name), { code: 'JUDGE_INVOLVED' }, name);
  const shown = await p.person('O. Side');
  assert.ok(shown.text.includes('It shows the opening hours') && fs.existsSync(path.join(shown.data.product, 'hours.txt')) && !fs.existsSync(path.join(shown.data.product, '.wizzed')) && !fs.existsSync(path.join(shown.data.product, 'x.txt')));
  await assert.rejects(p.person('O. Side', { accepts: 'yes' }), { code: 'EXAM_INVALID' });
  const words = ['release', '--exam', 'd1', '--judge', 'O. Side', '--accepts', 'yes', '--reason', 'All wishes are met', '--json'], ask = (before, env = {}) => startWz(words, { cwd: p.cwd, home: p.home, before, env });
  const [alone, session, no] = await Promise.all([ask([]), ask(PERSON, { WZ_SESSION: 's-1', WZ_AGENT: 'any' }), ask(PERSON, { TEST_SAYS: 'n' })]);
  assert.deepEqual([alone, session, no].map(r => JSON.parse(r.stdout).errors[0].code), ['NO_PERSON', 'EXAM_FROM_INSIDE', 'NOT_AGREED']);
  const yes = JSON.parse((await ask(PERSON)).stdout);
  assert.deepEqual([yes.exitCode, yes.data.run.judge.name, yes.data.run.judge.kind, yes.data.run.judge.accepts, yes.data.run.judge.reasons, yes.data.run.state], [0, 'O. Side', 'person', true, 'All wishes are met', 'open']);
});

test('T8-26 the marks are fixed before the build, every line needs a value, and only then the exam is passed', async t => {
  const p = examProject(t, { plan: { marks: { alone: 4 }, leftOut: [{ line: 'repeated', reason: 'The first run' }] } });
  await p.prepare(); p.planned({ marks: { alone: 1 } }); await p.start();
  await assert.rejects(p.measured({ lines: [good('lost')] }), { code: 'EXAM_NOT_ENDED' });
  p.commit('hours.txt', '9 to 5');
  const { run } = (await p.examine()).data;
  assert.deepEqual(run.marks.find(m => m.line === 'alone'), { line: 'alone', value: 4, usual: 8 }, 'a file that was changed later moves no mark');
  for (const bad of [{ line: 'nothing', value: 0 }, { line: 'hidden', value: 100 }, { line: 'judge', value: true }, { line: 'interventions', value: 0 }, { line: 'repeated', value: 3 }, { line: 'alone', value: true }, { line: 'faults', value: 0 }]) await assert.rejects(p.measured({ lines: [{ ...bad, source: 'x' }] }), e => e.exitCode === 2, bad.line);
  let r = await p.measured({ usage: '3 % of a week', interventions: [{ what: 'A new password', avoidable: false }], lines: PLAIN.filter(l => !['repeated', 'faults'].includes(l)).map(l => l === 'alone' ? { line: l, value: 4, source: 'journal' } : good(l)) });
  assert.deepEqual([r.data.run.open, r.data.run.state, line(r, 'interventions').value], [['judge', 'faults'], 'open', 0]);
  await assert.rejects(p.measured({ lines: [good('lost')] }), /does not change/);
  await startWz(['release', '--exam', 'd1', '--judge', 'O. Side', '--accepts', 'yes', '--reason', 'Fine'], { cwd: p.cwd, home: p.home, before: PERSON });
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 14 * 24 * 60 * 60_000 + 1000 });
  r = await p.measured({ lines: [good('faults')] });
  assert.deepEqual([r.data.run.state, r.data.run.open, r.exitCode], ['passed', [], undefined]);
});

test('T8-26 each line holds exactly at its mark, and one that does not fails the exam', async t => {
  const p = await delivered(t);
  for (const id of PLAIN.filter(l => l !== 'faults')) {
    const l = LINES.find(x => x.id === id), worse = l.kind === 'yes' ? false : l.kind === 'most' ? l.value + 1 : l.value - 1;
    const r = await p.measured({ lines: [{ line: id, value: worse, source: 'x' }] });
    assert.deepEqual([line(r, id).holds, r.data.run.state], ['no', 'failed'], id);
  }
  const r = await p.measured({ interventions: [{ what: 'Pressed a key', avoidable: true }], lines: [{ line: 'faults', value: 1, source: 'a report' }] });
  assert.deepEqual([line(r, 'interventions').holds, line(r, 'faults').holds], ['no', 'no'], 'a severe fault counts at once');
});

test('T8-26 the plan of the examiner: no unknown line, no mark that is none, and never without hidden tests and judge', async t => {
  const p = examProject(t);
  for (const bad of [{ marks: { nothing: 1 } }, { marks: { judge: false } }, { marks: { alone: -1 } }, ...['hidden', 'judge', 'nothing'].map(l => ({ leftOut: [{ line: l, reason: 'x' }] }))]) { p.planned(bad); await assert.rejects(p.prepare(), e => e.exitCode === 2, JSON.stringify(bad)); }
  assert.equal(p.asked.length, 0);
});

test('T8-26 the record lies on a branch of the coordination repository, without the trouble and the tests before the end, and keeps every run', async t => {
  const bare = path.join(tempFolder(t), 'coordination.git');
  git(path.dirname(bare), 'init', '-q', '--bare', '--template=', bare);
  const p = examProject(t, { settings: { coordination: { repository: bare } } }), there = () => git(bare, 'show', `exams/${NAME}:exams.json`);
  await p.begun();
  const before = there();
  for (const secret of [...p.words(), 'network is gone', 'Open the page']) assert.ok(!before.includes(secret), secret);
  assert.match(JSON.parse(before).runs[0].trouble.sha256, /^[0-9a-f]{64}$/);
  p.commit('hours.txt', '9 to 5'); p.says.walk = () => 'no'; await p.examine();
  assert.ok(there().includes('network is gone'));
  await p.prepare('d2'); await p.start('d2');
  assert.deepEqual(JSON.parse(there()).runs.map(r => [r.id, r.state]), [['d1', 'failed'], ['d2', 'running']]);
  // Another device was faster: nothing of it is lost.
  const push = coordination.push; let first = true;
  t.mock.method(coordination, 'push', async (where, branch, sha, expected) => { if (first) { first = false; const v = JSON.parse(there()); v.runs[0].usage = 'from elsewhere'; await push(where, branch, await coordination.commit(where, 'exams.json', JSON.stringify(v), 'x'), expected); } return push(where, branch, sha, expected); });
  await p.prepare('d3'); await p.start('d3');
  assert.deepEqual(JSON.parse(there()).runs.map(r => [r.id, r.usage]), [['d1', 'from elsewhere'], ['d2', null], ['d3', null]]);
});
