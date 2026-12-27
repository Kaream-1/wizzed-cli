'use strict';
// R3-44: a product plan counts only after the owner's yes to one exact commit. After that nobody changes a requirement, its test or the limits of
// a phase without a proposal, no ID is used again, and there is only one plan.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { check, disproved } = require('../core/product-plan-check.js');
const { open } = require('../core/product-plan-approval.js');
const { classify } = require('../core/class.js');
const sample = require('./sample-profile.js');
const { stateProject, NAME } = require('./state-project.js');
const { build, model, texts, SCOPE, SPEC, INDEX } = require('./plan-project.js');

const plan = async (change, edit) => (await build(change, edit)).plan, first = m => m.phases[1].requirements;
const against = async (approved, change, edit) => check(await plan(change, edit), { approved }).errors.map(e => `${e.code} ${e.message.replace(/^\S+(?:\.md)?(?::\d+)?: /, '')}`);
const ASK = 'List it under "Proposed changes" with what, why and effect, and wait for the owner', say = (row, ...more) => m => m.proposed.push([row, 'Say it better', 'It was not clear', 'None', ...more].slice(0, 4));
const both = (...changes) => m => changes.forEach(c => c(m));
const newOne = m => { first(m).push(['R1-04', 'S1-2', 'A search ignores accents', 'proposed', 'Search for one']); m.phases[1].packages[2][5] = 'R1-03, 04'; };
// R1-02 belongs to both scope items here, so that R1-03 can go without a change of the limits of its phase.
const wide = m => { first(m)[1][1] = 'S1-1, S1-2'; }, without = m => { first(m).splice(2, 1); m.phases[1].packages.pop(); };

for (const [name, change, expected, base] of [
  ['a changed requirement', m => { first(m)[1][2] = 'A damaged file is repaired'; }, `PLAN_CHANGED R1-02 differs from the approved plan. ${ASK}`],
  ['a changed test', m => { first(m)[1][4] = 'Look at it'; }, `PLAN_CHANGED R1-02 differs from the approved plan. ${ASK}`],
  ['a requirement that is gone', both(wide, without), `PLAN_CHANGED R1-03 was approved and is gone. ${ASK}`, wide],
  ['a new requirement', newOne, `PLAN_CHANGED R1-04 is new since the approved plan. ${ASK}`],
  ['a changed limit of a phase', m => { m.phases[2].limits = 'Groups too'; }, `PLAN_CHANGED the limits of phase 2 differ from the approved plan. ${ASK}`],
]) test(`T3-44 a session changes the approved plan by itself: ${name}`, async () => assert.deepEqual(await against([await plan(base)], change), [expected]));

test('T3-44 a proposal says what, why and with which effect, and then the check is quiet', async () => {
  const approved = [await plan()], change = m => { first(m)[1][2] = 'A damaged file is repaired'; };
  assert.deepEqual(await against(approved, both(change, say('R1-02'))), []);
  assert.deepEqual(await against(approved, both(newOne, say('R1-04'))), []);
  assert.deepEqual(await against(approved, both(m => { m.phases[2].limits = 'Groups too'; }, say('Phase 2'))), []);
  assert.equal((await against(approved, both(change, m => m.proposed.push(['R1-02', 'Repair it', 'Better', '']))))[0], `PLAN_CHANGED R1-02 differs from the approved plan. ${ASK}`, 'without its effect');
  assert.equal((await against([await plan(say('R1-02'))], both(change, say('R1-02')))).length, 1, 'a proposal that the owner has seen already covers nothing new');
  // Nothing else is protected: how it is built, and in which packages.
  assert.deepEqual(await against(approved, m => { m.phases[1].packages[1][4] = 'Damaged files'; }, f => { f[`${SPEC}/phase-01-sample.md`] = f[`${SPEC}/phase-01-sample.md`].replace('Name the file.', 'Name the file and go on.'); }), []);
});

test('T3-44 an ID is never reused or renumbered', async () => {
  const one = await plan(wide), two = await plan(both(wide, without)), again = both(wide, m => { first(m)[2][2] = 'Notes can be printed'; }, say('R1-03'));
  assert.deepEqual(await against([one, two], again), ['ID_REUSED R1-03 was used before for something else: "A word finds every note that holds it". Take a new ID']);
  assert.deepEqual(await against([one], both(wide, m => { first(m)[2] = ['R1-03', 'S1-2', 'Printing on paper works offline', 'proposed', 'Print']; }, say('R1-03'))), ['ID_REUSED R1-03 was used before for something else: "A word finds every note that holds it". Take a new ID'], 'also with a proposal');
  assert.deepEqual(await against([one, two], both(wide, say('R1-03'))), [], 'the same requirement may come back');
  assert.deepEqual(await against([one], both(wide, m => { first(m)[2][0] = 'R1-07'; m.phases[1].packages[2][5] = 'R1-07'; }, say('R1-07'))), ['PLAN_CHANGED R1-03 was approved and is called R1-07 now. An ID is never changed']);
  assert.deepEqual(await against([one], both(wide, newOne, say('R1-04'), m => { m.phases[1].packages[1][5] = 'R1-02, 03'; m.phases[1].packages[2].splice(4, 2, 'Paper', 'R1-04'); })), ['ID_REUSED WP1.03 was used before for something else: "Search". Take a new ID']);
});

test('T3-44 a phase that rests on an assumption which is wrong is named before it starts', async () => {
  const p = await plan(m => { m.assumptions[0][1] = 'One file is fast enough. Wrong on 3 January 2027'; }, f => { f[`${SPEC}/phase-02-sample.md`] = f[`${SPEC}/phase-02-sample.md`].replace('See the scope.', 'It rests on A1.'); });
  assert.deepEqual(disproved(p).map(a => [a.id, a.phases]), [['A1', [2]]]);
  assert.match(check(p).warnings.map(w => `${w.code} ${w.message}`).join('\n'), /ASSUMPTION_WRONG A1 is wrong .*phase 2 still names it/);
  assert.deepEqual([check(p).errors, disproved(await plan())], [[], []]);
});

test('T3-44 when a yes counts', async () => {
  const one = await plan(), other = await plan(m => { first(m)[1][4] = 'Look at it'; }), a = (decision, p, more) => ({ decision, commit: 'c', there: true, plan: p, ...more });
  assert.deepEqual(open(one, []), ['no decision of the owner accepts it']);
  assert.deepEqual(open(one, [a('accept', one)]), []);
  assert.deepEqual(open(one, [a('reject', one), a('accept', one)]), []);
  assert.deepEqual(open(one, [a('accept', one), a('return', other)]), [], 'a no to another text');
  assert.deepEqual(open(one, [a('accept', one), a('return', one)]), ['the owner took the yes back']);
  assert.deepEqual(open(one, [a('accept', one), a('reject', null, { there: false })]), ['the owner took the yes back'], 'a no that nobody can compare');
  assert.deepEqual(open(other, [a('accept', one)]), ['it changed after the owner\'s yes: R1-02']);
  assert.deepEqual(open(one, [a('accept', one), a('accept', other)]), ['it changed after the owner\'s yes: R1-02'], 'the newest yes decides');
  assert.match(open(one, [a('accept', null, { there: false })])[0], /is not there any more/);
  assert.match(open(one, [a('accept', null)])[0], /has no plan at this place/);
});

test('T3-44 the plan is protected', () => {
  const level = (file, change = () => {}) => { const p = sample(); p.facts.regulated = 'no'; change(p); return classify(p, [file]).class; }, moved = p => { p.productPlan = { scope: 'Scope', specification: 'Spec' }; };
  for (const f of [`${SCOPE}/index.md`, `${SPEC}/phase-01-sample.md`, INDEX, 'docs/plan/scope.md']) assert.equal(level(f), 'protected', f);
  assert.deepEqual([level('Scope/a.md', moved), level('Spec/a.md', moved), level('Scope/a.md'), level('docs/planning.md')], ['protected', 'protected', 'ordinary', 'ordinary']);
});

test('T3-44 the commands know the yes, and refuse a second plan', async t => {
  const p = await stateProject(t), files = (await build()).files, place = p.at('records', 'decisions', NAME);
  const decide = (n, commit, more) => { fs.mkdirSync(place, { recursive: true }); fs.writeFileSync(path.join(place, `${n}.json`), JSON.stringify({ schemaVersion: 1, type: 'plan', project: NAME, package: null, commit, class: null, decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '', at: `2026-12-26T10:00:0${n}Z`, secondsOnPage: null, details: {}, ...more })); };
  const agreed = p.commit(files), said = async () => { const r = p.ok(await p.wz(null, 'plan', '--status')); return r.data.approved || r.data.why.join('; '); };
  decide(1, agreed, { by: 'somebody' });
  assert.equal(await said(), 'no decision of the owner accepts it');
  decide(2, agreed);
  assert.equal(await said(), true);
  // A session changes a requirement on its branch, and brings a second plan along.
  p.git('checkout', '-q', '-b', 'wz/p/1');
  const changed = (await build(m => { first(m)[1][2] = 'A damaged file is repaired'; })).files;
  p.commit({ ...changed, 'notes/plan.md': texts(model())[`${SPEC}/phase-01-sample.md`] });
  const r = await p.wz(null, 'plan', '--check');
  assert.deepEqual([r.exitCode, r.errors.map(e => e.code)], [1, ['SECOND_PLAN', 'PLAN_CHANGED']]);
  const adopted = await p.wz(null, 'plan', '--adopt', 'notes');
  assert.deepEqual([adopted.exitCode, adopted.errors[0].code], [3, 'SECOND_PLAN']);
  decide(3, 'a'.repeat(40));
  assert.ok((await p.wz(null, 'plan', '--check')).errors.some(e => e.code === 'APPROVED_COMMIT_GONE'));
});
