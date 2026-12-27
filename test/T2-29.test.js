'use strict';
// R2-29: a security finding names entry, path and effect. A second session tries to refute each critical or major one. The result is
// confirmed, hypothesis or refuted.
const test = require('node:test'), assert = require('assert');
const { reviewable, answer, secure, weakness, tested } = require('./review-project.js');

const project = t => reviewable(t, { files: { 'src.txt': 'password\nsecond\n' }, change: p => { p.classes.careful = ['src.txt']; } });
// The newest one. The files are named by commit, so their order says nothing about the time.
const passOf = p => p.reviews().filter(r => r.kind === 'security').sort((a, b) => a.at < b.at ? -1 : 1).at(-1);

test('T2-29: two real and two false findings', async t => {
  const p = await project(t), four = [weakness({ claim: 'real one', severity: 'critical' }), weakness({ claim: 'false one' }), weakness({ claim: 'real two' }), weakness({ claim: 'false two', line: 2 })];
  p.security([secure({ findings: [...four, weakness({ claim: 'small', severity: 'minor' })] })], [tested('confirmed', 'refuted', 'hypothesis', { result: 'refuted', line: 2 })]);
  const r = await p.review(answer()), record = passOf(p), [author, , refuter] = [p.env.WZ_SESSION, ...p.sessions().slice(1).map(s => s.words[s.words.indexOf('--session-id') + 1])];
  assert.deepEqual(record.findings.map(f => [f.claim, f.status]), [['real one', 'confirmed'], ['false one', 'refuted'], ['real two', 'hypothesis'], ['false two', 'refuted'], ['small', 'hypothesis']]);
  assert.deepEqual([r.exitCode, r.errors.length, record.verdict, p.sessions().length], [1, 2, 'fail', 3]);
  assert.deepEqual([record.findings[3].test, record.findings[4].test], [{ result: 'refuted', why: 'Followed step by step', path: 'src.txt', line: 2 }, undefined]);
  assert.deepEqual([record.security.refuter.session, new Set([author, record.reviewer.session, refuter]).size], [refuter, 3]);
  // The second session gets the four, with everything that they name, and not the small one.
  const { input } = p.sessions()[2];
  assert.ok(['real one', 'false two', 'Anybody, with the field', 'The sums of all others', 'Try to refute findings'].every(x => input.includes(x)) && !input.includes('"small"'));
  const page = (await p.wz(['review', '--page'], p.env)).data;
  assert.deepEqual([page.findings.length, page.advice.decision, page.warnings.some(w => /Refuted by a second session.*false one/.test(w.text))], [3, 'return', true]);
});

test('T2-29: if everything is refuted the pass is a pass, and what was refuted stays in the record', async t => {
  const p = await project(t);
  p.security([secure({ findings: [weakness()] })], [tested('refuted')]);
  const r = await p.review(answer());
  assert.deepEqual([r.exitCode, passOf(p).verdict, passOf(p).findings[0].status], [0, 'pass', 'refuted']);
});

test('T2-29: answers that do not hold', async t => {
  const p = await project(t);
  let before = 0;
  const kinds = () => { const own = p.sessions().slice(before).map(s => s.input.includes('## The findings to test') ? 'refute' : s.input.includes('## Why this change') ? 'find' : 'general'); before = p.sessions().length; return own; };
  await t.test('a finding without its way in, its harm, a reason or a place does not count, but is named', async () => {
    p.security([secure({ findings: [weakness({ entry: ' ' }), weakness({ effect: undefined }), weakness({ why: '' }), weakness({ path: 'gone.txt' })] })]);
    const r = await p.review(answer()), record = passOf(p);
    assert.deepEqual([r.exitCode, kinds(), record.findings, record.notChecked.filter(n => n.includes('does not count')).length], [0, ['general', 'find', 'find'], [], 4]);
  });
  for (const [name, wrong, commit] of [['names no place', { result: 'refuted', path: undefined }, 'secret\n'], ['names a line that is not there', { result: 'refuted', line: 99 }, 'token\n']]) await t.test(`a refutation that ${name}: one more session, then the finding stays`, async () => {
    p.commit({ 'src.txt': commit, [`more-${wrong.line ?? 0}.txt`]: 'x\n' }); await p.final();
    p.security([secure({ findings: [weakness()] })], [tested(wrong)]);
    const r = await p.review(answer()), [f] = passOf(p).findings;
    assert.deepEqual([r.exitCode, kinds(), f.status, f.test.path], [1, ['general', 'find', 'refute', 'refute'], 'hypothesis', null]);
  });
  await t.test('a finding that got no answer: exit 4 and no record of the pass', async () => {
    const commit = p.commit({ 'src.txt': 'cookie\n', 'last.txt': 'x\n' }); await p.final();
    p.security([secure({ findings: [weakness(), weakness({ claim: 'other' })] })], [tested('refuted')]);
    const r = await p.review(answer());
    assert.deepEqual([r.exitCode, p.codes(r), kinds(), passOf(p).commit === commit], [4, ['NO_VALID_ANSWER'], ['general', 'find', 'refute', 'refute'], false]);
  });
});
