'use strict';
// R3-42: code checks the product plan by the list of Spec 03, section 3.12, writes the index of all requirements, and refuses a plan with an error.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { check, others } = require('../core/product-plan-check.js');
const { MARK, read } = require('../core/product-plan.js');
const { stateProject } = require('./state-project.js');
const { build, texts, model, viewOf, PROFILE, SCOPE, SPEC, INDEX } = require('./plan-project.js');
const { root } = require('./helpers.js');

const faults = async (change, edit, more) => { const { plan } = await build(change, edit); return check(plan, more).errors.map(e => e.message); };
const S = n => `${SCOPE}/phase-0${n}-sample.md`, P = n => `${SPEC}/phase-0${n}-sample.md`, in_ = (file, a, b) => f => { assert.ok(f[file].includes(a), a); f[file] = f[file].replace(a, () => b); };
const req = (m, id) => Object.values(m.phases).flatMap(p => p.requirements).find(r => r[0] === id), pack = (m, id) => Object.values(m.phases).flatMap(p => p.packages).find(r => r[0] === id);

test('T3-42 a clean plan stays quiet', async () => {
  const { plan } = await build();
  assert.deepEqual(check(plan), { errors: [], warnings: [] });
  assert.deepEqual([plan.requirements.length, plan.items.length, plan.packages.length, [...plan.phases.keys()]], [5, 3, 5, [1, 2]]);
});

// Name, change of the model or null, change of a text or null, and what must be said about it: no more and no less.
const PLANTED = [
  ['a requirement that stands twice', m => m.phases[1].requirements.push(['R1-03', 'S1-2', 'Again', 'stated', 'Look']), null, ['the requirement R1-03 stands twice']],
  ['a requirement without a scope item', m => { req(m, 'R1-02')[1] = ''; }, null, ['R1-02 names no scope item']],
  ['a scope item that does not exist', m => { req(m, 'R1-02')[1] = 'S1-9'; }, null, ['R1-02 names the scope item S1-9, which its phase does not have', 'S1-9 is named, and does not exist']],
  ['a scope item of another phase', m => { req(m, 'R1-02')[1] = 'S2-1'; }, null, ['R1-02 names the scope item S2-1, which its phase does not have']],
  ['a scope item that stands twice', m => m.phases[2].items.push(['S2-1', 'Again']), null, ['the scope item S2-1 stands twice']],
  ['a requirement without a work package', m => { pack(m, 'WP1.02')[5] = 'The end'; }, null, ['R1-02 has no work package']],
  ['a requirement in two work packages', m => { pack(m, 'WP1.03')[5] = 'R1-02, 03'; }, null, ['R1-02 stands in 2 work packages: WP1.02, WP1.03']],
  ['a work package with a requirement of another phase', m => { pack(m, 'WP1.03')[5] = 'R1-03; R2-01'; }, null, ['R2-01 stands in 2 work packages: WP1.03, WP2.01', 'WP1.03 names the requirement R2-01, which its phase does not have']],
  ['a requirement without a source label', m => { req(m, 'R1-02')[3] = 'somebody'; }, null, ['R1-02 has no source label (stated, agreed, implied, proposed, open, replaced)']],
  ['a requirement without a test', m => { req(m, 'R1-02')[4] = '–'; }, null, ['R1-02 has no test']],
  ['a scope item without a requirement', m => m.phases[2].items.push(['S2-2', 'Printing']), null, ['the scope item S2-2 has no requirement']],
  ['a phase without a scope', null, f => { delete f[S(2)]; }, ['phase 2 has no scope', 'R2-01 names the scope item S2-1, which its phase does not have', 'R2-02 names the scope item S2-1, which its phase does not have', 'S2-1 is named, and does not exist', 'S2-1 is named, and does not exist']],
  ['a phase with two specifications', null, f => { f[`${SPEC}/phase-02-more.md`] = '# More\n'; }, [`phase 2 has 2 files: ${SPEC}/phase-02-more.md, ${P(2)}`]],
  ['a missing part', null, f => { f[S(1)] = f[S(1)].replace('## Out of scope', '## Later'); }, ['phase 1 has no part "Out of scope"']],
  ['a missing part of the specification', null, f => { f[P(1)] = f[P(1)].replace('## 7. Risks', '## 7. Dangers'); }, ['phase 1 has no part "Risks"']],
  ['an empty part', null, in_(P(1), 'Name the file.', ''), ['the part "Failure behaviour" is empty. If it does not apply, say why in one line']],
  ['a work package above size M', m => { pack(m, 'WP1.03')[3] = 'L'; }, null, ['WP1.03 has the size "L", and only S and M are allowed. Split it']],
  ['a cycle', m => { pack(m, 'WP1.01')[2] = '02'; }, null, ['WP1.01 needs itself over other packages (cycle)', 'WP1.01 stands above WP1.02, which it needs', 'WP1.01 has step 1, too low: its needs allow step 2 at the earliest', 'WP1.02 has step 2, later than needed: step 1 is possible', 'WP1.03 has step 2, too low: its needs allow step 3 at the earliest']],
  ['an ID that does not exist', null, in_(P(1), 'See the scope.', 'See R1-09.'), ['R1-09 is named, and does not exist']],
  ['a decision that does not exist', null, in_(P(1), 'See the scope.', 'See O7.'), ['O7 is named, and does not exist']],
  ['a section that does not exist', null, in_(P(1), '(section 2)', '(section 9.1)'), ['there is no section 9.1 here']],
  ['the same at the beginning of a sentence', null, in_(P(1), 'See the scope.', 'See section 77.'), ['there is no section 77 here']],
  ['a section that another specification does not have', null, in_(P(1), '(section 2)', '(Spec 02, section 11)'), ['there is no section 11 (Spec 02, section 11)']],
  ['the same, with its place behind the number', null, in_(P(1), '(section 2)', '(sections 2 and 11 in Spec 02, and section 12 in Spec 02)'), ['there is no section 11 (sections 2 and 11 in Spec 02)', 'there is no section 12 (section 12 in Spec 02)']],
  ['a phase that does not exist', null, in_(S(1), 'No gate.', 'Phase 7 is ready.'), ['phase 7 is named, and does not exist']],
  ['a file that does not exist', null, in_(S(1), 'No gate.', 'See [this](../specification/gone.md).'), [`the link leads to ${SPEC}/gone.md, which is not there`]],
  ['a place in a file that does not exist', null, in_(S(1), 'No gate.', 'See [this](index.md#gone).'), [`the link leads to the place "gone", which is not in ${SCOPE}/index.md`]],
  ['a number without a source', null, in_(P(1), 'A note is plain text (section 2).', 'A search ends after 300 ms.'), ['the number 300 has no source and is not marked as a proposal or open']],
  ['an ID that the plan does not use again', null, in_(P(1), 'See the scope.', 'The number R1-02 is not used again.'), [`R1-02 is used, although ${P(1)}:4 says that it is not used again. Take a new ID`]],
  ['an index that is out of date', null, null, [`${INDEX} is out of date: R1-02`], f => { f[INDEX] = f[INDEX].replace('A damaged file', 'A broken file'); }],
  ['an index with a requirement that is gone', null, null, [`${INDEX} is out of date: R1-09`], f => { f[INDEX] += '| R1-09 | Gone | 1 | S1-1 | WP1.01 |\n'; }],
  ['no index', null, null, [`there is no ${INDEX}`], f => { delete f[INDEX]; }],
];
for (const [name, change, edit, expected, after] of PLANTED) test(`T3-42 ${name}`, async () => {
  let { files, plan } = await build(change ?? undefined, edit ?? undefined);
  if (after) { after(files); plan = await read(viewOf(files), PROFILE); }
  const found = check(plan).errors, bare = found.map(e => e.message.replace(/^\S+\.md(?::\d+)?: |^docs\/plan\/\w+: /, ''));
  assert.deepEqual(bare.sort(), [...expected].sort());
  assert.ok(found.every(e => e.code === (/used again/.test(e.message) ? 'ID_REUSED' : /index|requirements\.md/.test(e.message) && after ? 'INDEX_OUTDATED' : 'PLAN_FAULT')), JSON.stringify(found));
});

test('T3-42 what is allowed', async () => {
  const quiet = async (edit, why, change) => assert.deepEqual(await faults(change, edit), [], why);
  await quiet(in_(P(1), 'A note is plain text (section 2).', 'A search ends after 300 ms (proposal).'), 'a number that is marked');
  await quiet(in_(P(1), 'A note is plain text (section 2).', 'All numbers are proposals. A search ends after 300 ms.'), 'a file that marks all its numbers');
  await quiet(in_(P(1), 'A note is plain text (section 2).', '**1. One file or many**'), 'a numbered heading in bold');
  await quiet(in_(P(1), 'A note is plain text (section 2).', '```\nR9-99, section 77, 300 ms\n```'), 'a block of code');
  await quiet(in_(P(1), 'See the scope.', 'The numbers R1-08 and S1-7 are not used again.'), 'IDs that are named because they ended');
  await quiet(in_(P(1), '(section 2)', '(sections 2 and 3 in Spec 02)'), 'sections of another file, named behind them');
  await quiet(f => { for (const k in f) f[k] = f[k].replaceAll('\n', '\r\n'); }, 'other ends of lines');
  await quiet(undefined, 'a size with a reason', m => { pack(m, 'WP1.03')[3] = 'M (one screen)'; });
});

test('T3-42 the small form: one phase, each side in one file', async () => {
  const t = texts(model()), deeper = s => s.replace(/^# (.*)$/m, '').replace(/^## (?:\d+\. )?/gm, '### '), top = s => s.replace(/^# .*$/m, '');
  const files = { 'docs/plan/scope.md': `# Notes\n${top(t[`${SCOPE}/index.md`]).replace('phase 2 shares', 'later ones share')}\n## Phase 1\n${deeper(t[S(1)])}`, 'docs/plan/specification.md': `# How\n${top(t[`${SPEC}/architecture.md`])}\n## Phase 1\n${deeper(t[P(1)]).replace(' (section 2)', '')}` };
  files['docs/plan/scope.md'] = files['docs/plan/scope.md'].replace(/^\| O1 .*$/m, '| O1 | What colour? | Any | WP1.03 |');
  files['docs/plan/specification.md'] = files['docs/plan/specification.md'].replace('| WP1.03 | 2 | 01 |', '| WP1.03 | 2 | 01, O1 |');
  const plan = await read(viewOf(files), PROFILE);
  assert.deepEqual([plan.requirements.length, [...plan.phases.keys()], plan.decisions.length], [3, [1], 1]);
  assert.deepEqual(check(plan).errors.map(e => e.message), [`there is no ${INDEX}`]);
});

test('T3-42 only one product plan', async () => {
  const { files } = await build(), t = texts(model()), old = { 'old/spec.md': t[P(1)], 'old/other.md': '# Nothing\n| A | B |\n|---|---|\n| x | y |\n' };
  const view = viewOf({ ...files, ...old });
  assert.deepEqual(await others(view, PROFILE), ['old']);
  assert.deepEqual(await others(view, { ...PROFILE, productPlan: { old: ['old/**'] } }), []);
  assert.deepEqual(await others(viewOf(files), PROFILE), []);
  const { plan } = await build();
  assert.deepEqual(check(plan, { second: ['old'] }).errors.map(e => [e.code, e.message]), [['SECOND_PLAN', 'old holds a second product plan']]);
});

test('T3-42 the command checks, writes the index and refuses a plan with an error', async t => {
  const p = await stateProject(t), at = f => fs.readFileSync(path.join(p.cwd, f), 'utf8'), plan = (...words) => p.wz(null, 'plan', ...words);
  assert.equal((await plan('--check')).errors[0].code, 'NO_PRODUCT_PLAN');
  assert.match((await plan('--status')).text, /has no product plan/);
  p.write(texts(model()));
  const before = p.git('status', '--porcelain');
  assert.deepEqual((await plan('--check')).errors.map(e => e.code), ['INDEX_OUTDATED']);
  assert.equal(p.git('status', '--porcelain'), before, 'the check changes nothing');
  assert.equal((await plan('--index')).data.changed, true);
  assert.ok(at(INDEX).includes(MARK));
  assert.match(at(INDEX), /^\| R1-02 \| A damaged file is named and never overwritten \| 1 \| S1-1 \| WP1\.02 \|$/m);
  assert.equal((await plan('--index')).data.changed, false);
  const good = await plan('--check');
  assert.deepEqual([good.exitCode, good.data.requirements], [0, 5]);
  p.write({ [P(1)]: at(P(1)).replace('| Damage a file |', '| – |') });
  const bad = await plan('--check');
  assert.deepEqual([bad.exitCode, bad.errors.map(e => e.code)], [1, ['PLAN_FAULT']]);
  p.write({ [INDEX]: '# Ours\n' });
  const refused = await plan('--index');
  assert.deepEqual([refused.exitCode, refused.errors[0].code, at(INDEX)], [3, 'NOT_OUR_INDEX', '# Ours\n']);
  for (const words of [[], ['--check', '--index'], ['--adopt'], ['--check', 'docs']]) assert.equal((await plan(...words)).errors[0].code, 'WRONG_USE', words.join(' '));
});

// The templates say what each part holds. Filled in, they are a plan that the check accepts.
test('T3-42 the templates pass the check once they are filled in', async () => {
  const from = path.join(root, 'templates', 'product-plan'), list = fs.readdirSync(from, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name));
  const each = text => text.replace(/^\|.*<n>.*$/gm, l => `${l.replaceAll('<n>', '1')}\n${l.replaceAll('<n>', '2')}`); // The tables of the index have a row for each phase.
  const fill = (text, n) => text.replaceAll('<n>', n).replace(/<[^>\n]+>/g, 'words'), sets = { large: {}, small: {} };
  for (const file of list) {
    const name = path.relative(from, file).replaceAll(path.sep, '/'), text = fs.readFileSync(file, 'utf8');
    if (name.startsWith('small/')) sets.small[`docs/plan/${name.slice('small/'.length)}`] = fill(text, '1');
    else if (/phase-NN/.test(name)) for (const n of ['1', '2']) sets.large[`docs/plan/${name.replace('NN-name', `0${n}-words`)}`] = fill(text, n);
    else sets.large[`docs/plan/${name}`] = fill(each(text), '1');
  }
  for (const [kind, files] of Object.entries(sets)) {
    const plan = await read(viewOf(files), PROFILE);
    assert.ok(plan?.requirements.length, kind);
    assert.deepEqual(check(plan).errors.map(e => e.message), [`there is no ${INDEX}`]);
  }
});
