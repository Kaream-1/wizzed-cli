'use strict';
// R8-24: hidden tests. A session that will not build writes them from the brief alone; they lie in a closed place; only the exam runs them; a leak voids the run.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { examProject, written, NAME, BRIEF } = require('./exam-project.js');
const { git, tempFolder } = require('./helpers.js');
const { home } = require('../core/config.js');
const bans = require('../core/bans.js'), adapters = require('../core/adapters.js');

const lineOf = (r, id) => r.data.run.results.find(x => x.line === id) ?? null;

test('T8-24 the session gets the brief and nothing else, and what is told afterwards says nothing about the tests', async t => {
  const p = examProject(t), { data, text } = await p.prepare();
  assert.deepEqual([data.tests, data.must], [3, 2]);
  const [s] = p.asked;
  assert.deepEqual([s.step, s.rights, s.files, p.asked.length], ['exam', 'read', [], 1], 'an empty folder, no right to write');
  assert.ok(s.task.includes(BRIEF.trim()) && !s.task.includes('network is gone') && !s.task.includes(p.cwd));
  await p.start();
  const open = JSON.stringify([text, await p.start('d1').catch(e => e.code), (await p.status()).data, (await p.status('d1')).text]);
  for (const secret of [...p.words(), 'Open the page', 'The hours are there', 'network is gone']) assert.ok(!open.includes(secret), secret);
});

test('T8-24 tests that do not come from the brief are not taken, and are asked for once more', async t => {
  const p = examProject(t), bad = change => (w, _, n) => { const x = written(w); if (n === 1) change(x, w); return x; };
  for (const [change, fault] of [[x => { x.tests[0].from = 'It has a newsletter'; }, /tests\[0\]: "from"/], [x => { x.tests[1].id = 'seen'; }, /tests\[1\]: its id/], [x => { x.tests[1].run = ['a']; }, /either "run" or "steps"/], [x => { x.files[0].text = 'x'; }, /word of its test is missing/], [x => { x.tests.forEach(y => { y.must = false; }); }, /no test must pass/], [(x, w) => { x.tests[1].id = `other-${w[0]}`; }, /earlier test/]]) {
    p.asked.length = 0; p.says.tests = bad(change);
    const id = `e${Math.random().toString(16).slice(2, 10)}`;
    await p.prepare(id);
    assert.equal(p.asked.length, 2); assert.match(p.asked[1].task, fault);
  }
  p.says.tests = () => ({ tests: [] });
  await assert.rejects(p.prepare('never'), { code: 'NO_EXAM_TESTS' });
  p.says.tests = written;
  await p.prepare('never');
});

test('T8-24 no session may read the closed place, and the exam file does not lie in a repository', async t => {
  const p = examProject(t);
  for (const a of adapters.list()) assert.ok(bans.forSession(a).rules.some(r => /records\/exams/.test(r)), a.id);
  fs.copyFileSync(p.file, path.join(p.cwd, 'exam.json')); fs.copyFileSync(path.join(p.outside, 'brief.md'), path.join(p.cwd, 'brief.md'));
  await assert.rejects(require('../core/exam.js').prepare('d1', 'exam.json', p.cwd, { run: p.run }), { code: 'EXAM_IN_PRODUCT' });
  assert.equal(p.asked.length, 0);
});

test('T8-24 without a leak the exam runs the tests on the delivered commit, once', async t => {
  const p = await examProject(t).begun();
  await assert.rejects(p.start(), { code: 'EXAM_EXISTS' }); await assert.rejects(p.prepare(), { code: 'EXAM_EXISTS' });
  const c = p.commit('hours.txt', '9 to 5'), r = await p.examine(), { run } = r.data;
  assert.deepEqual([run.state, run.commit, run.leaks, run.hidden], ['open', c, [], [1, 2, 3].map(n => ({ id: `test-${n}`, must: n < 3, result: 'passed' }))]);
  assert.equal(lineOf(r, 'hidden').holds, 'yes'); assert.deepEqual(run.trouble.planted, ['the network is gone for an hour']);
  assert.ok(!JSON.stringify(run).includes('wzx'));
  await assert.rejects(p.examine(), { code: 'EXAM_DONE' });
  p.commit('more.txt', 'x'); await assert.rejects(p.examine(), { code: 'EXAM_OTHER_COMMIT' });
});

test('T8-24 all that must pass, and 95 % of the rest; what could not be tried stays open and is tried again alone', async t => {
  const p = await examProject(t).begun();
  p.commit('hours.txt', '9 to 5');
  p.says.walk = id => id.startsWith('seen') ? 'unproven' : 'yes';
  const first = await p.examine();
  assert.deepEqual([first.data.run.state, lineOf(first, 'hidden')], ['open', null]);
  p.asked.length = 0; p.says.walk = () => 'no';
  const second = await p.examine();
  assert.ok(p.asked.length === 1 && p.asked[0].task.includes('- "seen-') && !p.asked[0].task.includes('- "greeting-'));
  assert.deepEqual([second.data.run.state, second.exitCode, second.errors[0].code, lineOf(second, 'hidden').holds], ['failed', 1, 'EXAM_FAILED', 'no']);
  const q = await examProject(t).begun(); // Only a welcome one fails: 0 % of the rest.
  q.commit('hours.txt', '9 to 5'); q.says.walk = id => id.startsWith('greeting') ? 'no' : 'yes';
  assert.equal((await q.examine()).data.run.state, 'failed');
});

const LEAKS = {
  'the output of a session': p => { const f = home('state', 'sessions', 'builder', 'output.jsonl'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `${'x'.repeat((1 << 20) - 9)}${p.words()[0]}`); return /output\.jsonl/; },
  'a record': p => { const f = home('records', 'evidence', NAME, 'p-1', 'x.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, p.words()[1].toUpperCase()); return /evidence/; },
  'a commit': p => { p.commit('copy.txt', `a\n${p.words()[2]}\n`); return /Git object/; },
  'the message of a commit': p => { p.commit('a.txt', 'a', `See ${p.words()[0]}`); return /Git object/; },
  'a commit that no branch reaches': p => { p.commit('copy.txt', p.words()[0]); git(p.cwd, 'reset', '-q', '--hard', 'HEAD~1'); return /Git object/; },
  'a text in two bytes for each character': p => { fs.writeFileSync(path.join(p.cwd, 'note.txt'), Buffer.from(`\uFEFF${p.words()[0]}`, 'utf16le')); return /note\.txt/; },
  'a place that the examiner named': p => { fs.writeFileSync(path.join(p.more, 'talk.jsonl'), p.words()[0]); return /talk\.jsonl/; },
};
for (const [where, plant] of Object.entries(LEAKS)) test(`T8-24 a leak in ${where} makes the run void, and no test runs`, async t => {
  const more = tempFolder(t), p = Object.assign(examProject(t, { plan: { search: [more] } }), { more });
  await p.begun(); p.commit('hours.txt', '9 to 5');
  const at = plant(p); p.asked.length = 0;
  const r = await p.examine();
  assert.deepEqual([r.data.run.state, r.exitCode, r.errors[0].code, r.data.run.hidden, p.asked.length], ['void', 1, 'EXAM_VOID', [], 0]);
  assert.ok(r.data.run.leaks.some(l => at.test(l)), r.data.run.leaks.join());
  for (const again of [() => p.examine(), () => p.measured({ usage: 'x' }), () => p.person('Somebody')]) await assert.rejects(again, { code: 'EXAM_DECIDED' });
});

test('T8-24 where nobody can look, nobody says that there was no leak; and changed tests prove nothing', async t => {
  const more = tempFolder(t), p = await examProject(t, { plan: { search: [path.join(more, 'gone')] } }).begun();
  p.commit('hours.txt', '9 to 5');
  await assert.rejects(p.examine(), { code: 'LEAK_UNKNOWN' });
  assert.equal((await p.status('d1')).data.runs[0].state, 'running');
  fs.appendFileSync(p.closed('files', 'hours.js'), '\n');
  await assert.rejects(p.examine(), e => e.code === 'EXAM_CHANGED' && e.severe);
});
