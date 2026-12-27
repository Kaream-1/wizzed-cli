'use strict';
// R2-19: a package without a contract gets an approval page with the parts of section 5, and it fits one screen for an ordinary change.
// A package of an objective gets the same summary without a question. (Ten real changes were measured by hand: docs/adr/0022.)
const test = require('node:test'), assert = require('assert');
const { reviewable, answer, finding, node } = require('./review-project.js');
const { as, agreed } = require('./owner.js');

const TITLES = ['1  What changes', '2  Class: ', '3  Warnings: ', '4  Checks: ', '5  Findings that remain: ', '6  Acceptance criteria', '7  How to undo it', '8  Accept this commit?'];
const parts = text => TITLES.map(t => text.split('\n').findIndex(l => l.startsWith(t)));
// A line that is wider than the window needs more than one.
const height = text => text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 120)), 0);

test('T2-19: the page of a change, before and after its review', async t => {
  // The component lacks documentation. That says nothing about this change, which has a test that fails without it.
  const p = await reviewable(t, { checks: [node('unit', "process.exit(require('fs').existsSync('src.txt') ? 0 : 1)")], files: { 'test/sum.txt': 'x\n' }, change: (x, folder) => { agreed()(x, folder); x.components[0].documentsLeftOut = []; } }), page = env => p.wz(['review', '--page'], env ?? p.env);
  await t.test('without a review it advises against a decision, and names nothing as good', async () => {
    const r = await page();
    assert.equal(r.exitCode, 0, JSON.stringify(r.errors));
    assert.equal(r.data.advice.decision, null);
    assert.ok(r.data.warnings.some(w => w.grave && /Nobody has reviewed/.test(w.text)));
  });
  await t.test('with a review: all eight parts in their order, on one screen', async () => {
    assert.equal((await p.review(answer())).exitCode, 0);
    const { data } = await page(), said = await as(p, ['review', '--decide', 'accept'], { says: 'n' }), text = said.shown;
    const at = parts(text);
    assert.ok(at.every((n, i) => n >= 0 && (!i || n > at[i - 1])), text);
    assert.ok(height(text) <= 45, `${height(text)} lines:\n${text}`);
    for (const s of ['The report shows a sum', 'The reviewer: Yes.', 'passed   unit', 'yes      a1: The report has a sum (unit)', 'not_run', 'No CI', 'git revert', 'Without an answer nothing happens', 'git diff ']) assert.ok(text.includes(s), `${s} is not in\n${text}`);
    assert.equal(data.advice.decision, 'accept');
    assert.deepEqual(data.warnings.filter(w => /^No documentation/.test(w.text)).map(w => w.grave), [false]);
    assert.ok(data.warnings.length && !/no warning/i.test(data.advice.text), 'a warning is there, so the advice names it');
    assert.deepEqual([said.exitCode, said.errors[0].code], [3, 'NOT_AGREED']);
  });
  await t.test('the owner has no claim, and a released package shows the same', async () => {
    const r = await page({ PATH: p.env.PATH });
    assert.deepEqual([r.data.package, r.data.review.verdict], ['p-1', 'pass']);
  });
});

test('T2-19: what is wrong stands on the page, and the advice follows it', async t => {
  const criteria = [{ id: 'a1', statement: 'The report has a sum', proof: 'check:unit' }, { id: 'a2', statement: 'The button is there', proof: 'check:unit' }];
  const p = await reviewable(t, { files: { 'other.txt': 'x\n' }, criteria, change: agreed(criteria) });
  const both = met => [{ id: 'a1', visible: false, met: 'yes', why: 'x' }, { id: 'a2', visible: true, met, why: 'x' }];
  await t.test('nobody saw it in the product: a warning in the first place', async () => {
    assert.equal((await p.review(answer({ acceptance: both('yes') }))).exitCode, 0);
    const { data } = await p.wz(['review', '--page'], p.env);
    assert.deepEqual([data.advice.decision, data.warnings[0].text], [null, 'Not shown in the started product: a2']);
  });
  await t.test('a finding: return it', async () => {
    p.commit({ 'other.txt': 'y\n' }); await p.final();
    assert.equal((await p.review(answer({ findings: [finding()], acceptance: both('yes') }))).exitCode, 1);
    const { data } = await p.wz(['review', '--page'], p.env);
    assert.deepEqual([data.advice.decision, data.open.map(f => f.claim)], ['return', ['The sum is wrong']]);
  });
  await t.test('a commit without evidence: no decision', async () => {
    p.commit({ 'other.txt': 'z\n' });
    const { data } = await p.wz(['review', '--page'], p.env);
    assert.deepEqual([data.ready, data.advice.decision], [false, null]);
  });
});

test('T2-19: a package of an objective has no question of its own', () => {
  const { textOf } = require('../core/page.js');
  const p = { package: 'p-1', title: 'A sum', goal: '', commit: 'a'.repeat(40), base: 'b'.repeat(40), target: { branch: 'main' }, branch: 'wz/p-1/1', objective: 'obj-1', changed: 1, class: { class: 'ordinary', reasons: [] }, protectedUsers: [], ready: true, review: null, warnings: [], checks: [], findings: [], open: [], unmet: [], acceptance: [], decided: null, project: 'x' };
  assert.match(textOf(p), /8 {2}No question\n.*obj-1/);
  assert.doesNotMatch(textOf(p), /--decide/);
});
