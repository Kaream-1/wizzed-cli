'use strict';
// R12-04: triggers decide when a lesson is looked for, after success and after failure. At most one candidate per package, and none for work as planned.
const test = require('node:test'), assert = require('assert');
const { stateProject, NAME } = require('./state-project.js');
const { here } = require('./owner.js');
const { recorder, hold } = require('./recorder.js');
const { load } = require('../core/profile.js');
const fingerprint = require('../core/fingerprint.js'), lessons = require('../core/lessons.js'), outcome = require('../core/outcome.js');

const print = says => `unit:${fingerprint.of('unit', `running tests\nError: ${says} at /x`)}`;
const LESSON = { text: 'Round only at the end', notWhen: 'amounts are whole numbers', form: 'check' };
const FOUND = { path: 'wizzed.json', line: 1, cause: 'it rounds too early', command: 'look sum', evidence: '12.01', approach: 'round once', planFault: false };
// Stands in for the program of a diagnose session.
const says = (answer, ran = [{ text: 'look sum', output: '12.01\n' }]) => { const asked = [], run = async o => { asked.push(o); return { outcome: 'finished', answer: JSON.stringify(answer), seen: { ran } }; }; return { asked, run }; };

const tries = (r, n, text) => r.session({}).then(() => r.commit(`${n}`)).then(() => r.check(text === true, undefined, text === true ? undefined : text));
const good = async (r, n = 9) => { await tries(r, n, true); await r.review(); await r.say('accept'); };
// Six like these make two attempts the usual number: a failed check, its repair, and nothing else.
const planned = says => async r => { await tries(r, 1, says); await good(r); };
const stories = {
  'f-1': async r => { await tries(r, 1, 'one'); await tries(r, 2, 'one'); await r.diagnosed({ ...FOUND, lesson: LESSON }, [print('one')]); await good(r); }, // the same failure twice
  'f-2': async r => { await tries(r, 1, 'two'); await tries(r, 2, 'three'); await good(r); }, // late
  'f-3': async r => { await tries(r, 1, true); await r.review(); await r.say('return', { reason: 'incomplete' }, 'incomplete: the unit is missing'); await good(r); }, // returned
  'n-1': planned('four'), 'n-2': planned('five'), 'n-3': planned('six'),
  's-1': good, 's-2': good, // right at once, where two attempts are usual
};

test('T12-04: eight packages, exactly five candidates', async t => {
  here(t);
  const p = await stateProject(t, { packages: Object.fromEntries(Object.keys(stories).map(n => [n, {}])) });
  for (const [id, story] of Object.entries(stories)) { hold(p, id); await story(recorder(p, id)); }
  p.git('checkout', '-q', 'main');
  const at = { root: p.cwd, ...await load(p.cwd), branch: 'main' }; at.commit = at.target.commit;
  const { outcomes } = await outcome.settle(at), first = await lessons.settle(NAME, outcomes);
  await t.test('the one that was diagnosed already needs no session', () => {
    assert.deepEqual(first.added.map(l => [l.id, l.package, l.trigger, l.status]), [['l-001', 'f-1', 'same-failure', 'candidate']]);
    const [l] = first.added;
    assert.deepEqual([l.lesson, l.cause, l.evidence, l.notWhen, l.form, l.formRef, l.appliesTo.check, `unit:${l.appliesTo.fingerprint}`], [LESSON.text, 'wizzed.json:1: it rounds too early', ['look sum: 12.01'], LESSON.notWhen, 'check', null, 'unit', print('one')]);
  });
  await t.test('four more have a trigger; what went as planned has none', () => assert.deepEqual(first.due.map(x => [x.outcome.package, x.found.trigger]).sort(), [['f-2', 'solved-late'], ['f-3', 'returned'], ['s-1', 'went-better'], ['s-2', 'went-better']]));
  await t.test('an answer without a lesson, or without proof, leaves nothing', async () => {
    for (const s of [says(FOUND), says({ ...FOUND, lesson: { ...LESSON, notWhen: ' ' } }), says({ ...FOUND, lesson: LESSON }, [])]) {
      const r = await lessons.look(at, first.due.slice(0, 1), s);
      assert.deepEqual([r.added, r.warnings.map(w => w.code), s.asked.length], [[], ['LESSON_OPEN'], 2]);
    }
    assert.equal(lessons.read(NAME).size, 1);
  });
  await t.test('one session for each of the four, and then nothing is open', async () => {
    const s = says({ ...FOUND, lesson: LESSON }), r = await lessons.look(at, first.due, s);
    assert.deepEqual([r.warnings, s.asked.length, lessons.read(NAME).size], [[], 4, 5]);
    const of = name => s.asked.find(o => o.task.startsWith(`Find out why the work package ${name} `)).task;
    assert.match(of('f-3'), /return, incomplete: the unit is missing/);
    assert.match(of('f-2'), /git diff [0-9a-f]{40} [0-9a-f]{40}/);
    const again = await lessons.settle(NAME, outcomes);
    assert.deepEqual([again.added, again.due, lessons.lines(NAME).length], [[], [], 5]);
    assert.ok([...lessons.read(NAME).values()].every(l => l.status === 'candidate' && l.cause && l.evidence.length && l.notWhen));
  });
});

test('T12-04: a change after the yes is "escaped", and a failure of an earlier package counts as the same', () => {
  const o = (name, more) => ({ package: name, commit: 'a'.repeat(40), class: 'ordinary', decision: 'accept', decisions: [{ at: '2026-01-01T00:00:00Z', commit: 'a'.repeat(40), decision: 'accept' }], attempts: 2, repairs: 1, failures: [], observed: [], ...more });
  const f = { class: 'F3', what: 'unit', fingerprint: 'b'.repeat(16), commit: 'c'.repeat(40) };
  assert.equal(lessons.triggerOf(o('x', { observed: [{ commit: 'd'.repeat(40), from: null, files: [] }] }), []).trigger, 'escaped');
  assert.equal(lessons.triggerOf(o('x', { failures: [f] }), []), null);
  assert.equal(lessons.triggerOf(o('x', { failures: [f] }), [o('y', { failures: [f] })]).trigger, 'same-failure');
  assert.equal(lessons.triggerOf(o('x', { failures: 'unavailable', attempts: 'unavailable', repairs: 'unavailable' }), []), null, 'what nobody knows gives no reason');
});
