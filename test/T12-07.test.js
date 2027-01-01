'use strict';
// R12-07: `wz doctor` shows per project how many failures returned although a lesson was active, beside first attempts, repairs, returns by reason
// and usage per accepted package, each with its number of cases. Under 20 cases it says "too few".
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { stateProject, NAME } = require('./state-project.js');
const learning = require('../core/learning.js'), lessons = require('../core/lessons.js');

const sha = n => n.toString(16).padStart(40, '0'), PRINT = 'a'.repeat(16), day = n => `2026-03-${String(n + 1).padStart(2, '0')}T10:00:00.000Z`;
const TOKENS = n => ({ input: n, output: 1, cacheRead: 1000, cacheWrite: 1 });
const made = (n, more = {}) => ({ schemaVersion: 1, id: `o-p-${n}`, at: day(n), project: NAME, package: `p-${n}`, commit: sha(n), class: 'ordinary', decision: 'accept', feedback: 'explicit', decisions: [{ at: day(n), commit: sha(n), decision: 'accept', reason: null, words: null }],
  attempts: 1, repairs: 0, failures: [], findings: [], refused: 0, tokens: TOKENS(n), sessions: [], observed: [], ...more });
const back = (n, reason, decision = 'return') => ({ decisions: [{ at: day(n), commit: sha(n), decision, reason, words: null }, ...(decision === 'return' ? [{ at: day(n), commit: sha(n), decision: 'accept', reason: null, words: null }] : [])] });
const failed = (n, what = 'unit') => ({ attempts: 2, repairs: 1, failures: [{ class: 'F3', what, fingerprint: PRINT, commit: sha(n), at: day(n) }] });
const lesson = (at, more) => ({ schemaVersion: 1, id: 'l-001', at, status: 'active', project: NAME, package: 'p-0', trigger: 'returned', lesson: 'x', cause: 'x', evidence: ['x'], notWhen: 'x', appliesTo: { steps: [], technology: [], traits: [], paths: [], check: 'unit', fingerprint: PRINT }, reach: 'project', form: 'check', formRef: 'check:sum', outsideText: false, feedback: 'none', replaces: null, until: null, states: { faulty: null, repaired: null }, ...more });
// 25 packages: 1 fails before the lesson, 5 after it, 2 and 3 went back, 4 was rejected, of 6 nobody knows the numbers.
const all = Array.from({ length: 25 }, (_, n) => made(n, { 1: failed(1), 2: { ...back(2, 'incomplete'), attempts: 2 }, 3: { ...back(3, 'incomplete'), attempts: 2 }, 4: { ...back(4, 'not-wanted', 'reject'), decision: 'reject' }, 5: failed(5), 6: { attempts: 'unavailable', repairs: 'unavailable', failures: 'unavailable', tokens: 'unavailable' } }[n]));

test('T12-07: the numbers, counted by hand', () => {
  const { returned, figures } = learning.work(all, [lesson(day(2))]);
  assert.deepEqual(returned, [{ package: 'p-5', lesson: 'l-001', what: 'unit', commit: sha(5) }]);
  assert.deepEqual(figures.returned, { cases: 22, value: 1 });
  assert.deepEqual(figures.firstAttempt, { cases: 24, value: 19 }); // All of 25 but 1, 2, 3, 4, 5 and 6.
  assert.deepEqual(figures.repairs, { cases: 24, value: 2 });
  assert.deepEqual(figures.returns, { cases: 25, value: { incomplete: 2, 'not-wanted': 1 } });
  assert.deepEqual(figures.tokens, { cases: 23, value: 15 }); // 0 to 24 without 4 and 6: the middle one is 13, and 2 more each.
  assert.match(learning.textOf(figures).join('\n'), /Returns by reason: incomplete 2, not-wanted 1, in 25 packages/);
});
test('T12-07: the new check of a lesson that fails counts too; one that is retired does not', () => {
  const own = all.with(5, made(5, failed(5, 'sum')));
  assert.equal(learning.work(own, [lesson(day(2))]).returned.length, 1);
  assert.equal(learning.work(all, [lesson(day(2)), lesson(day(4), { status: 'retired' })]).returned.length, 0);
  assert.equal(learning.work(all, [lesson(day(2), { status: 'candidate' })]).returned.length, 0);
});
test('T12-07: 19 cases are too few, and 20 are enough', () => {
  const value = n => learning.work(all.slice(0, n), []).figures.returns.value;
  assert.deepEqual([value(19), value(20)], [null, { incomplete: 2, 'not-wanted': 1 }]);
});
test('T12-07: wz doctor shows it, and names a returning failure however few cases there are', async t => {
  const p = await stateProject(t), put = (kind, list) => { const file = p.at('records', kind, `${NAME}.jsonl`); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, list.map(x => `${JSON.stringify(x)}\n`).join('')); };
  assert.deepEqual(learning.look(NAME), { data: null, warnings: [], errors: [], lines: [] });
  put('outcomes', all.slice(0, 7)); put('lessons', [lesson(day(2))]);
  assert.equal(lessons.read(NAME).size, 1);
  const r = await p.wz(null, 'doctor');
  assert.match(r.text, /Learning in this project:\n {4}Failures that returned although a lesson was active: too few cases \(4, it takes 20\)\n {4}Accepted at the first attempt: too few cases \(6, it takes 20\)/);
  assert.deepEqual([r.data.learning.returns, r.warnings.filter(w => w.code === 'FAILURE_RETURNED').length], [{ cases: 7, value: null }, 1]);
  fs.appendFileSync(p.at('records', 'lessons', `${NAME}.jsonl`), '{}\n');
  assert.deepEqual(learning.look(NAME).warnings.map(w => w.code), ['DAMAGED_RECORD']);
});
