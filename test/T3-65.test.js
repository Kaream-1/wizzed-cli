'use strict';
// R3-65 and R3-67: what counts as a recorded assumption, and which question may reach the owner. The rules alone, on real commits, without a session.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git, tempFolder } = require('./helpers.js');
const assumptions = require('../core/assumptions.js');
const cards = require('../core/cards.js');
const { contract } = require('./objective-project.js');
const { uses, stand, said } = require('./assumption-loop.js');


function project(t) {
  const cwd = tempFolder(t), run = (...words) => git(cwd, ...words);
  run('init', '-q', '-b', 'main'); run('config', 'user.name', 'a'); run('config', 'user.email', 'a@example.invalid');
  const commit = (files, message) => { for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(cwd, f), text); run('add', '-A'); run('commit', '-q', '--allow-empty', '-m', message); return run('rev-parse', 'HEAD'); };
  const base = commit({ 'a.txt': 'a\n' }, 'start');
  return { commit, look: (known = []) => assumptions.look(cwd, base, run('rev-parse', 'HEAD'), known, contract()) };
}

test('R3-65 ten gaps of a brief are recorded before they are used', async t => {
  const p = project(t), ids = Array.from({ length: 10 }, (_, i) => `gap-${i + 1}`);
  p.commit({}, `What the brief leaves open\n\n${ids.map(id => said(id)).join('\n\n')}`);
  p.commit(Object.fromEntries(ids.map(id => [`${id}.js`, uses(id)])), 'Work');
  const r = await p.look();
  assert.deepEqual([r.faults, r.said.map(a => a.id)], [[], ids]);
});

test('R3-65 without a way back, not recorded, or recorded after its use: each is named', async t => {
  const without = project(t);
  without.commit({}, said('as-1', { 'How to change': null }));
  assert.match((await without.look()).faults.join(), /as-1: "How to change:" is missing/);

  const never = project(t);
  never.commit({ 'b.js': uses('as-2') }, 'Work');
  assert.match((await never.look()).faults.join(), /as-2: b\.js uses it, and it is not recorded/);

  const late = project(t);
  late.commit({ 'c.js': uses('as-3') }, 'Work');
  late.commit({}, said('as-3'));
  assert.match((await late.look()).faults.join(), /as-3: c\.js used it before it was recorded/);
  // The repair: the place is written again, now that it is recorded.
  late.commit({ 'c.js': `const x = 1; ${uses('as-3')}` }, 'Again');
  assert.deepEqual((await late.look()).faults, []);
});

test('R3-66 what cannot be undone needs a stand-in with a mark, and cannot be called undoable', async t => {
  const p = project(t);
  p.commit({}, said('as-4', { 'Can be undone': 'no' }));
  assert.match((await p.look()).faults.join(), /mark the place and add "Stand-in/);
  const question = { 'Can be undone': 'no', 'Stand-in (money: 12 USD a month)': 'May the mail service cost that?' };
  const q = project(t);
  q.commit({}, said('as-5', question));
  assert.match((await q.look()).faults.join(), /no file marks the place/);
  q.commit({ 'd.js': stand('as-5') }, 'The place');
  const r = await q.look();
  assert.deepEqual([r.faults, r.said[0].standIn], [[], { reason: 'money', fact: '12 USD a month', question: 'May the mail service cost that?' }]);
});

// The first ten planted cases for the list of what cannot be undone, and ten that must stay quiet.
const LASTING = { 'delete-data': 'Delete the old customer records', 'overwrite-data': 'Convert the live data without a copy', message: 'Send a mail to all customers', payment: 'Charge the real card at sign-up', publish: 'Publish the package in the public registry', name: 'Register the domain for the shop', terms: 'Accept the terms of the mail service', licence: 'Put a licence on the published code', 'personal-data': 'Share personal data with the statistics service', 'lost-key': 'Destroy the encryption key after the export' };
const HARMLESS = ['Prices are in euro', 'The list shows twenty lines', 'Delete the temporary file after the test', 'The button says Send', 'A name has at most 80 letters', 'Dates are written like 2026-12-28', 'The report is a CSV file', 'Test data is made up', 'The page is in English', 'An empty field counts as zero'];
test('R3-66 the list of what cannot be undone finds ten planted cases and no harmless one', () => {
  for (const [id, text] of Object.entries(LASTING)) assert.equal(assumptions.lasting(text)?.id, id, text);
  for (const text of HARMLESS) assert.equal(assumptions.lasting(text), null, text);
});

test('R3-67 one question for each reason counts, and one whose reason does not fit does not', () => {
  const fits = { requirement: 'a1', money: '12 USD a month', account: 'the mail service', publication: 'the public registry', 'not-undoable': 'delete-data', 'outside-mandate': 'src/billing/list.js' };
  for (const [reason, fact] of Object.entries(fits)) assert.equal(cards.unfit({ reason, fact }, contract()), null, reason);
  const not = { requirement: 'a9', money: 'a faster database', account: '-', publication: '?', 'not-undoable': 'the colour', 'outside-mandate': 'src/export/list.js' };
  for (const [reason, fact] of Object.entries(not)) assert.ok(cards.unfit({ reason, fact }, contract()), reason);
  assert.match(cards.unfit({ fact: 'x' }), /none of the six reasons/);
  const where = { project: 'p', objective: 'obj-1', key: 'k' };
  assert.throws(() => cards.ask(where, { about: 'owner', question: 'Which database?', costOfWaiting: 'nothing' }), e => e.code === 'CARD_REFUSED');
  assert.throws(() => cards.ask(where, { about: 'owner', reason: 'money', fact: 'a faster database', question: 'Which database?', costOfWaiting: 'nothing' }), e => e.code === 'CARD_REFUSED');
});

test('R3-65 the one that the owner would most likely change comes first, and the next commission asks about a wrong one', () => {
  const one = (id, more) => ({ id, text: id, reason: 'r', canUndo: true, status: 'open', source: 'brief', dependsOnIt: ['p1'], standIn: null, ...more });
  const list = [one('plain'), one('usual', { source: 'usual choice' }), one('lasting', { canUndo: false }), one('outcome', { changesOutcome: true }), one('wrong', { status: 'wrong', why: 'no', dependsOnIt: ['p1', 'p2', 'p3'] })];
  assert.deepEqual(assumptions.ordered(list).map(a => a.id), ['wrong', 'outcome', 'lasting', 'usual', 'plain']);
  assert.deepEqual(assumptions.questions(list).map(q => [q.id, q.dependsOnIt]), [['wrong', ['p1', 'p2', 'p3']], ['lasting', ['p1']]]);
});
