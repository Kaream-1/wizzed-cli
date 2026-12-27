'use strict';
// The script for R3-10 and R3-12: labels and numbers of a specification, and drafts that never say yes for the owner. That a person agrees
// with the labels of real specifications, and what a session writes, is not shown here, so these tests do not have the number of the rows.
const test = require('node:test'), assert = require('assert');
const { LABELS } = require('../core/product-plan.js');
const { apply, placeOf, readArea, readChange } = require('../core/behaviour.js');
const { objectiveProject, contract, plan, json, ID, CONTRACT, PLAN } = require('./objective-project.js');

const FILE = 'docs/changes/loans.md', RIGHT = `# Longer loans
Readers asked for more time.

## Added
### loans
- \`shelf extend <book> <days>\` moves the last day of a loan. (stated: the owner, 3 May)

## Changed
### loans
- Before: A book is lent for 14 days.
- Now: A book is lent for 21 days,
  also to a guest. (agreed)

## Removed
### fees
- A late book costs 10 cents a day. (implied)

## Not part of it
- Paying a fee
`;
const faults = (from, to, anchor) => { assert.ok(!from || RIGHT.includes(from), from); return readChange(from ? RIGHT.replace(from, () => to) : RIGHT, FILE, anchor).faults.map(f => `${f.path.slice(FILE.length)} ${f.message}`); };
const NONE = `has no source label (${LABELS.join(', ')})`, NUMBER = 'has no source and is not marked as a proposal or open';

test('a right specification stays quiet, and its sentences are found', () => {
  const found = readChange(RIGHT, FILE);
  assert.deepEqual([found.faults, found.open, [...found.areas.keys()]], [[], [], ['loans', 'fees']]);
  assert.deepEqual(found.areas.get('loans').changed.map(({ before, text, label }) => [before, text, label]), [['A book is lent for 14 days', 'A book is lent for 21 days, also to a guest', 'agreed']]);
  assert.deepEqual(readChange(RIGHT.replaceAll('\n', '\r\n'), FILE), found, 'line ends change nothing');
});

for (const label of LABELS.filter(l => l !== 'replaced')) test(`the label "${label}" is known`, () => assert.deepEqual(faults('(implied)', `(${label})`), []));

const PLANTED = [
  ['a sentence without a label', ' (implied)', '', [`:16 "A late book costs 10 cents a day" ${NONE}`]],
  ['a bracket that is no label', '(implied)', '(see the talk with Ana)', [`:16 "A late book costs 10 cents a day. (see the talk with Ana)" ${NONE}`]],
  ['a changed sentence without a label', ' (agreed)', '', [`:11 "Now: A book is lent for 21 days, also to a guest" ${NONE}`]],
  ['a replaced sentence', '(implied)', '(replaced)', [':16 "A late book costs 10 cents a day" is replaced, so it cannot be built any more']],
  ['a number in the text', 'Readers asked for more time.', 'It must answer in 200 ms.', [`:2 the number 200 ${NUMBER}`]],
  ['a number in a list outside the sentences', '- Paying a fee', '- More than 40 readers', [`:19 the number 40 ${NUMBER}`]],
  ['a sentence under no area', '### fees\n', '', [':15 "A late book costs 10 cents a day" stands under no area. Write a heading with the name of the area above it']],
  ['a change without what was before', '- Before: A book is lent for 14 days.\n', '', [':10 "Now: A book is lent for 21 days, also to a guest": a changed sentence needs two entries, "Before: …" and right after it "Now: …"']],
  ['an area that cannot be a file', '### fees', '### ../fees', [':15 "../fees" cannot be the name of an area: it is the name of its file, without .md']],
];
for (const [name, from, to, expected] of PLANTED) test(`planted: ${name}`, () => assert.deepEqual(faults(from, to), expected));

test('a marked number stays quiet, and an open sentence is listed', () => {
  for (const text of ['It must answer in 200 ms (proposal).', 'It must answer in 200 ms, stated by the owner.', 'See section 4 of R1-02, 3 May 2026.']) assert.deepEqual(faults('Readers asked for more time.', text), [], text);
  assert.deepEqual(readChange(RIGHT.replace('(implied)', '(open)'), FILE).open, [{ path: `${FILE}:16`, text: 'A late book costs 10 cents a day' }]);
});

test('an anchor names one part of a text, and a text of another kind is left alone', () => {
  const two = `# Both\n\n${RIGHT.replace(/^#/gm, '##')}\n## Search\n\n### Added\n#### search\n- A word finds a book. (stated)\n`;
  assert.deepEqual([...readChange(two, FILE, 'search').areas.keys()], ['search']);
  assert.deepEqual([...readChange(two, FILE, 'longer-loans').areas.keys()], ['loans', 'fees']);
  assert.deepEqual(readChange(two, FILE, 'gone').faults.map(f => f.message), ['has no heading for "#gone"']);
  assert.equal(readChange('# A plan\n\n| ID | Requirement |\n|---|---|\n| R1-01 | 5 books |\n', FILE), null);
  assert.deepEqual([placeOf('docs/a.md#b'), placeOf('./docs/a.md'), placeOf('https://example.com/a.md'), placeOf('../a.md'), placeOf('a talk'), placeOf(null)], [{ file: 'docs/a.md', anchor: 'b' }, { file: 'docs/a.md', anchor: null }, null, null, null, null]);
});

test('a description says where each sentence comes from', () => {
  assert.deepEqual(readArea('# Loans\nWhat a reader can do.\n\n- A book is lent for 14 days. (agreed)\n- A guest pays\n', 'docs/behaviour/loans.md').faults, [{ path: 'docs/behaviour/loans.md:5', message: `"A guest pays" ${NONE}` }]);
});

test('a change has to fit to what is there', () => {
  const change = readChange(RIGHT, FILE), said = now => apply(new Map(now), change, FILE).faults.map(f => f.message);
  assert.deepEqual(said([['loans', ['A book is lent for 14 days']], ['fees', ['A late book costs 10 cents a day']]]), []);
  assert.deepEqual(said([]), [], 'an area without a file gets it with this change');
  assert.deepEqual(said([['loans', ['A book is lent for 30 days', '`shelf extend <book> <days>` moves the last day of a loan']], ['fees', []]]), ['the description of "loans" does not say "A book is lent for 14 days"', 'the description of "loans" says "`shelf extend <book> <days>` moves the last day of a loan" already', 'the description of "fees" does not say "A late book costs 10 cents a day"']);
});

// --- wz objective --check ---

const said = r => ({ errors: r.errors.map(e => `${e.code} ${e.message}`), warnings: r.warnings.filter(w => w.code !== 'QUESTION_OPEN' || w.message.startsWith('docs/')).map(w => w.code) });
const source = (more = {}) => plan(p => { Object.assign(p.milestones[0].packages[0], { source: FILE, touches: ['src/export/**', 'docs/behaviour/**'] }, more); });
const mandate = c => { c.approved = false; c.mandate.paths.push('docs/behaviour/**'); };

test('drafts of an objective: the files are valid, nobody said yes, and each fault is named', async t => {
  const p = await objectiveProject(t), draft = (c, pl, more = {}) => p.write({ [CONTRACT]: json(contract(c)), [PLAN]: json(pl), [FILE]: RIGHT, ...more });
  p.commit({ 'docs/behaviour/loans.md': '# Loans\n\n- A book is lent for 14 days. (agreed)\n', 'docs/behaviour/fees.md': '# Fees\n\n- A late book costs 10 cents a day. (stated)\n' });
  p.git('checkout', '-q', '-b', 'draft');
  draft(mandate, source());
  let r = await p.check();
  assert.deepEqual([said(r).errors, r.data.specifications], [[], [{ package: 'obj-1-p1', source: FILE, areas: ['loans', 'fees'] }]]);
  assert.ok(!said(r).warnings.includes('APPROVED_IN_DRAFT'));
  p.commit({});
  const status = await p.status();
  assert.deepEqual([status.objective[ID], status.package], ['it is not on main', {}], 'so no package of it is offered');

  // The second package goes on where the first one ends.
  draft(mandate, plan(pl => { const [a, b] = pl.milestones[0].packages; Object.assign(a, { source: FILE, touches: ['src/export/**', 'docs/behaviour/**'] }); Object.assign(b, { source: 'docs/changes/again.md', touches: ['docs/behaviour/loans.md'] }); }),
    { 'docs/changes/again.md': '# Again\n\n## Changed\n### loans\n- Before: A book is lent for 21 days, also to a guest\n- Now: A book is lent for 28 days (stated)\n' });
  assert.deepEqual(said(await p.check()).errors, []);

  draft(c => { mandate(c); c.approved = true; }, source({ touches: ['src/export/**'] }), { [FILE]: RIGHT.replace('for 14 days', 'for 15 days').replace(' (implied)', ''), 'docs/behaviour/new.md': '- Nothing is said about where this comes from\n' });
  r = said(await p.check());
  assert.deepEqual(r.errors.filter(e => e.startsWith('SPEC')).map(e => e.replace(/^\S+ /, '').replace(/\(stated.*/, '')), [`${FILE}:16: "A late book costs 10 cents a day" has no source label `, `${FILE}:11: the description of "loans" does not say "A book is lent for 15 days"`,
    ...['loans', 'fees'].map(a => `${FILE}: changes what docs/behaviour/${a}.md says, and obj-1-p1 may not touch this file`)]);
  assert.ok(r.errors.some(e => e.startsWith('DESCRIPTION_REFUSED docs/behaviour/new.md:1')), r.errors.join('\n'));
  assert.ok(r.warnings.includes('APPROVED_IN_DRAFT'));
});

test('a draft of one small package is looked at without an objective', async t => {
  const p = await objectiveProject(t);
  p.git('checkout', '-q', '-b', 'draft');
  const draft = more => p.write({ ...p.packageFiles({ 'p-new': { approved: false, source: FILE, touches: ['src/**', 'docs/behaviour/**'], ...more } }), [FILE]: RIGHT });
  draft();
  let r = await p.check('p-new');
  assert.deepEqual([r.exitCode, r.errors, r.warnings, r.data.packages, r.data.objectives], [0, [], [], ['p-new'], []]);
  p.commit({});
  assert.equal((await p.status()).package['p-new'], 'it is not on main');
  draft({ approved: true, source: 'docs/changes/gone.md' });
  assert.deepEqual(said(await p.check('p-new')), { errors: [], warnings: ['APPROVED_IN_DRAFT', 'SOURCE_MISSING'] });
  draft({ size: 'XL' });
  r = await p.check('p-new');
  assert.deepEqual([r.exitCode, r.errors.length], [1, 1]);
  assert.match(r.errors[0].message, /p-new\.json: size/);
  // What was merged before is history: the description has moved on, and nobody asks again.
  draft(); p.git('checkout', '-q', 'main'); p.git('merge', '-q', '--no-edit', 'draft');
  p.commit({ 'docs/behaviour/loans.md': '# Loans\n\n- A book is lent for a year. (stated)\n' });
  assert.deepEqual([(r = await p.check()).errors, r.data.specifications], [[], []]);
  assert.equal((await p.check('p-none')).errors[0].code, 'NO_OBJECTIVE');
});
