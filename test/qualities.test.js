'use strict';
// The script for R3-53: what a product must be especially good at, and a choice that breaks it without a reason. Whether a session names
// the right ones for three briefs is shown by the cases of the skill, so these tests do not have the number of the row.
const test = require('node:test'), assert = require('assert');
const { check } = require('../core/product-plan-check.js');
const { judge, newComponents, ofPlan, readRecord } = require('../core/qualities.js');
const { build, SCOPE } = require('./plan-project.js');
const { objectiveProject, contract, json, CONTRACT } = require('./objective-project.js');

const found = async (change, edit) => { const { plan } = await build(change, edit), r = check(plan); return [...r.errors.map(e => e.message.replace(/^\S+ /, '')), ...r.warnings.map(w => w.code)]; };
const INDEX = `${SCOPE}/index.md`;

test('the strengths of a product plan are read', async () => {
  const { strong, weaker, faults } = ofPlan((await build()).plan);
  assert.deepEqual([strong, weaker, faults], [[{ what: 'No note is lost', proof: 'check:unit' }], 'The speed of the search', []]);
  for (const proof of ['at most 200 ms', 'session', 'the owner looks at it']) assert.deepEqual(await found(m => { m.strengths[0][1] = proof; }), [], proof);
});

for (const [name, change, edit, expected] of [
  ['more than three', m => { m.strengths = ['a', 'b', 'c', 'd'].map(x => [`Quality ${x}`, 'session']); }, undefined, ['names 4 strengths, at most 3 can be strong']],
  ['none', m => { m.strengths = []; }, undefined, ['names nothing that the product must be especially good at']],
  ['one without a proof', m => m.strengths.push(['It is nice', 'surely']), undefined, ['"It is nice" has neither a number nor a proof (check:<id>, session or owner)']],
  ['nothing may be weaker', m => { m.weaker = ''; }, undefined, ['does not say what may be weaker for it ("May be weaker: …")']],
  ['the text of the template', m => { m.weaker = '<what may suffer for them>'; }, undefined, ['does not say what may be weaker for it ("May be weaker: …")']],
  ['an older plan without them', undefined, f => { f[INDEX] = f[INDEX].replace('## Strengths', '## Other things'); }, ['NO_STRENGTHS']],
]) test(`planted in a plan: ${name}`, async () => assert.deepEqual(await found(change, edit), expected));

const RECORD = `# How a sale is stored

| Option | Helps | Harms |
|---|---|---|
| A file on the till | No sale is lost, simple to change | Reports of all tills |
| Only on the server | Reports of all tills | No sale is lost |

Chosen: A file on the till
`;
const STRONG = ['No sale is lost'], said = (from, to, strong = STRONG) => { assert.ok(RECORD.includes(from), from); const r = judge(readRecord(RECORD.replace(from, () => to)), strong, 'r.md'); return [r.faults.map(f => f.message), r.notes.map(n => n.message)]; };
const HARM = '"Only on the server" harms "No sale is lost", which this product must be especially good at, and no reason is given ("Accepted: No sale is lost, because …")';

test('a choice that breaks a named quality without a reason is reported, and nothing else is', () => {
  const server = 'Chosen: Only on the server', file = 'Chosen: A file on the till';
  assert.deepEqual(said(file, file), [[], []]);
  assert.deepEqual(said(file, server), [[HARM], []]);
  assert.deepEqual(said(file, `**Chosen:** Only on the server`), [[HARM], []], 'emphasis changes nothing');
  for (const no of ['Accepted: No sale is lost', 'Accepted: No sale is lost, yes', 'Accepted: Reports of all tills, because the owner reads them daily']) assert.deepEqual(said(file, `${server}\n\n${no}`), [[HARM], []], no);
  assert.deepEqual(said(file, `${server}\n\nAccepted: No sale is lost, because each till has a printed roll`), [[], []]);
  assert.deepEqual(said(file, server, []), [[], []], 'a quality that nobody named is no reason to complain');
});

test('a record says what was chosen, and looks at each named quality', () => {
  const file = 'Chosen: A file on the till';
  assert.deepEqual(said(file, ''), [['compares options and does not say which one is chosen ("Chosen: …")'], []]);
  assert.deepEqual(said(file, 'Chosen: Paper'), [['"Paper" is chosen, and is none of the options'], []]);
  assert.deepEqual(said(file, file, ['It works without a network']), [[], ['does not say which option helps or harms "It works without a network"']]);
  assert.equal(readRecord('# Prices\n\n| Option | Price |\n|---|---|\n| A | 5 |\n'), null, 'a table of another kind is left alone');
});

test('a component is new if the target branch does not know it or holds no file of it, and the mandate reaches it', () => {
  const at = (id, path) => ({ id, path }), target = { components: [at('app', '.'), at('empty', 'later')] }, here = { components: [...target.components, at('till', 'till')] };
  const brings = (...paths) => newComponents({ mandate: { paths } }, { here, profile: target, files: ['src/a.js'] });
  assert.deepEqual([brings('src/**'), brings('till/**'), brings('later/store/**'), brings('**')], [[], ['till'], ['empty'], ['empty', 'till']]);
});

test('drafts: a contract for a new component names its qualities, and a record is judged by them', async t => {
  const p = await objectiveProject(t), profile = JSON.parse(p.git('show', 'main:wizzed.json'));
  p.git('checkout', '-q', '-b', 'draft');
  profile.components.push({ ...profile.components[0], id: 'till', path: 'till' });
  const rest = 'Topic: sales\nPaths: till/**\nSimplest: A file on the till\nGiven up: one report of all tills\nReversibility: hard\nWay back: read all files once\nExpected: no sale is missing, seen in check:unit\nLook again: with the second shop\nKept by: check:unit\nBrings: nothing\n';
  const draft = (qualities, record = RECORD) => p.write({ 'wizzed.json': json(profile), 'docs/decisions/store.md': record + rest,
    [CONTRACT]: json(contract(c => { c.approved = false; c.mandate.paths.push('till/**'); if (qualities) c.qualities = qualities; })) });
  const codes = r => [r.errors.map(e => e.code), r.warnings.map(w => w.code).filter(c => /QUALIT/.test(c))], bad = RECORD.replace('Chosen: A file on the till', 'Chosen: Only on the server');
  const named = { strong: [{ what: 'No sale is lost', proof: 'check:unit' }], weaker: 'Speed of the reports' };
  draft(null, bad);
  assert.deepEqual(codes(await p.check()), [[], ['NO_QUALITIES']], 'no quality is named yet, so none is broken');
  draft(named, bad);
  const r = await p.check();
  assert.deepEqual([r.exitCode, ...codes(r)], [1, ['CHOICE_UNEXPLAINED'], []]);
  assert.equal(r.errors[0].message, `docs/decisions/store.md:8: ${HARM}`);
  draft(named);
  assert.deepEqual(codes(await p.check()), [[], []]);
});
