'use strict';
// R3-33: one current description of the behaviour, by area. Each change is stated against it, and the branch that makes the change brings
// the description up to date, so that both become valid with the same merge. Real final checks, one change after the other.
const test = require('node:test'), assert = require('assert');
const { claimed, node } = require('./claimed-project.js');
const { git } = require('./helpers.js');
const { apply, described, readChange } = require('../core/behaviour.js');
const { atCommit } = require('../core/objectives.js');

const LOANS = 'docs/behaviour/loans.md', FEES = 'docs/behaviour/fees.md';
const SPECS = {
  'c-1': '# Loans\n\n## Added\n### loans\n- A book is lent for 14 days. (stated)\n- A guest pays 2 euros. (agreed)\n',
  'c-2': '# Longer loans\n\n## Changed\n### loans\n- Before: A book is lent for 14 days.\n- Now: A book is lent for 21 days. (stated)\n\n## Added\n### fees\n- A late book costs 10 cents a day. (agreed)\n',
  'c-3': '# Guests are welcome\n\n## Removed\n### loans\n- A guest pays 2 euros. (stated)\n\n## Changed\n### fees\n- Before: A late book costs 10 cents a day.\n- Now: A late book costs 5 cents a day. (stated)\n',
};
const place = id => `docs/changes/${id}.md`;
const file = (id, source) => JSON.stringify({ schemaVersion: 1, id, title: `Title of ${id}`, component: 'app', goal: '', exclusions: [], source, acceptance: [{ id: 'a1', statement: 'works', proof: 'check:unit' }],
  needs: [], touches: ['src/**', 'docs/**'], environment: [], size: 'S', priority: 50, approved: true, unattended: false, waitsFor: null }, null, 2);

test('T3-33 three changes after each other: the description equals the last state, and a small text change does not touch it', async t => {
  const p = await claimed(t, [node('unit', '')], { claim: false }), g = (...words) => git(p.cwd, ...words);
  g('checkout', '-q', 'main');
  p.commit({ ...Object.fromEntries(Object.entries(SPECS).flatMap(([id, text]) => [[place(id), text], [`.wizzed/packages/${id}.json`, file(id, place(id))]])), '.wizzed/packages/c-4.json': file('c-4', null) });
  const ok = r => { assert.deepEqual(r.errors, []); return r; }, now = async () => described(await atCommit(p.cwd, g('rev-parse', 'main'), 'main'), {});
  const begin = async (id, files) => { g('checkout', '-q', '-b', `wz/${id}/1`, 'main'); ok(await p.wz(['claim', id])); p.commit(files); };
  const look = async () => { const r = await p.final(), own = r.data.results.find(x => x.check === 'wz.behaviour'); return [r.exitCode, own?.result, own?.message]; };
  const end = async id => { ok(await p.wz(['claim', id, '--release'])); g('checkout', '-q', 'main'); g('merge', '-q', '--no-ff', '-m', `Merge ${id}`, `wz/${id}/1`); };
  const RIGHT = [0, 'passed', 'the description says what the specification says'];

  // The code alone is not enough: each sentence that is missing is named, and an area gets its file with its first change.
  await begin('c-1', { 'src/a.txt': 'one\n' });
  let [exit, result, message] = await look();
  assert.deepEqual([exit, result], [1, 'failed']);
  assert.match(message, /^2 faults by this change: docs\/behaviour\/loans\.md: does not say "A book is lent for 14 days"/);
  p.commit({ [LOANS]: '# Loans\n\n- A book is lent for 14 days. (stated)\n- A guest pays 2 euros. (agreed)\n' });
  assert.deepEqual(await look(), RIGHT);
  await end('c-1');

  // What was true before must be gone, and what is new needs its source.
  await begin('c-2', { 'src/a.txt': 'two\n', [LOANS]: '# Loans\n\n- A book is lent for 14 days. (stated)\n- A book is lent for 21 days. (stated)\n- A guest pays 2 euros. (agreed)\n', [FEES]: '# Fees\n\n- A late book costs 10 cents a day.\n' });
  [exit, result, message] = await look();
  assert.deepEqual([exit, result], [1, 'failed']);
  assert.match(message, /^2 faults by this change: docs\/behaviour\/loans\.md: still says "A book is lent for 14 days"/);
  p.commit({ [LOANS]: '# Loans\n\n- A book is lent for 21 days. (stated)\n- A guest pays 2 euros. (agreed)\n', [FEES]: '# Fees\n\n- A late book costs 10 cents a day. (agreed)\n' });
  assert.deepEqual(await look(), RIGHT);
  await end('c-2');

  await begin('c-3', { 'src/a.txt': 'three\n', [LOANS]: '# Loans\n\n- A book is lent for 21 days. (stated)\n', [FEES]: '# Fees\n\n- A late book costs 5 cents a day. (stated)\n' });
  assert.deepEqual(await look(), RIGHT);
  await end('c-3');

  // The last state, worked out from the three changes alone.
  let state = new Map();
  for (const [id, text] of Object.entries(SPECS)) { const { after, faults } = apply(state, readChange(text, place(id)), place(id)); assert.deepEqual(faults, []); state = after; }
  assert.deepEqual(await now(), state);
  assert.deepEqual(Object.fromEntries(state), { loans: ['A book is lent for 21 days'], fees: ['A late book costs 5 cents a day'] });

  await begin('c-4', { 'src/a.txt': 'three, with a better word\n' });
  assert.deepEqual(await look(), [0, undefined, undefined], 'nothing asks for the description');
  await end('c-4');
  assert.deepEqual(await now(), state);
});
