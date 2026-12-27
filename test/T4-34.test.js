'use strict';
// R4-34: the context packet begins with the recovered state. Reports are marked, and what is contradicted appears only as a contradiction.
const { test } = require('node:test'), assert = require('assert');
const { runProject } = require('./run-project.js');
const { LIMIT } = require('../core/packet.js');

const GOAL = 'Orders keep their number, "even if" somebody deletes the one before.';
const sectionOf = (text, name) => text.split(`\n## ${name}\n`)[1]?.split('\n## ')[0].split('\n').filter(l => l.startsWith('- ')) ?? [];

test('T4-34 an old note against a check, a failed approach and a replaced decision: each stands where it belongs', async t => {
  const p = await runProject(t, { packages: { 'p-1': { goal: GOAL, acceptance: [{ id: 'a1', statement: 'the number stays', proof: 'check:unit' }, { id: 'a2', statement: 'it is fast', proof: 'check:more' }] }, 'p-other': {} } });
  // Decided earlier on the target branch: one for these paths, one for others, and one that was taken back.
  p.commit({ 'p-1/base.txt': 'base\n' }, 'Base\n\nDecision (storage): plain files\nDecision (names): short ones');
  p.commit({ 'p-other/a.txt': 'x\n' }, 'Other\n\nDecision: only for others');
  p.commit({ 'p-1/gone.txt': 'x\n' }, 'Gone\n\nDecision: a decision that was taken back'); p.git('revert', '--no-edit', 'HEAD');
  p.git('push', '-q', 'origin', 'main');

  p.git('checkout', '-q', '-b', 'wz/p-1/1'); p.ok(await p.wz('s', 'claim', 'p-1'));
  p.commit({ 'p-1/counter.txt': 'counter\n' }, 'Count upwards'); const tried = p.git('rev-parse', 'HEAD'); p.git('revert', '--no-edit', 'HEAD');
  p.commit({ 'p-1/a.txt': 'one\n' }, 'Store it\n\nDecision (storage): a database\nFailed: a counter in memory, because it begins again after a restart');
  const note = p.commit({ 'p-1/b.txt': 'two\n' }, 'a1 is done');
  await p.prove('p-1', ['unit'], 'failed'); await p.prove('p-1', ['more']);
  p.ok(await p.wz('s', 'claim', 'p-1', '--release')); p.git('checkout', '-q', 'main');

  const { text, tokens, entries } = p.ok(await p.run('p-1', '--dry')).data.packet, all = name => sectionOf(text, name).join('\n');
  assert.ok(tokens < LIMIT, String(tokens));
  assert.ok(entries.every(e => e.source && /^[0-9a-f]{40}$/.test(e.commit)));
  // The order of the specification, section 3.7.
  const order = [...text.matchAll(/^## (.*)$/gm)].map(m => m[1]), ORDER = ['Goal', 'Open criteria', 'Contradictions', 'Last failure', 'Failed approaches', 'Next step', 'Decisions', 'Finished criteria'];
  assert.deepEqual(order.filter(s => ORDER.includes(s)), ORDER);
  assert.ok(all('Goal').includes(GOAL), 'in the words of the owner');
  assert.match(all('Open criteria'), /a1.*the number stays/); assert.match(all('Finished criteria'), /^- a2: it is fast \[verified; evidence, check:more; [0-9a-f]{12}\]$/m);
  // The old note: only as a contradiction, with both sources.
  assert.match(all('Contradictions'), /a1 is done[\s\S]*unit failed/);
  assert.equal(text.split('a1 is done').length, 2, 'it stands there once');
  assert.ok(text.includes(note.slice(0, 12)));
  // What was tried.
  const failed = all('Failed approaches');
  assert.match(failed, /Taken back: Count upwards \[verified; Git; /); assert.match(failed, /a counter in memory, because it begins again after a restart \[reported; commit message; /);
  assert.ok(tried);
  // Only the decisions that still hold, for these paths.
  const decided = all('Decisions');
  assert.match(decided, /storage: a database \[reported; /); assert.match(decided, /names: short ones \[reported; /);
  for (const no of ['plain files', 'only for others', 'a decision that was taken back']) assert.equal(decided.includes(no), false, no);
  assert.match(all('Next step'), /contradictions/);
});

test('T4-34 when space is short, goal, open criteria, contradictions and failed approaches stay', async t => {
  const long = 'longer and longer, '.repeat(25), p = await runProject(t); // An entry is cut at 400 characters, so it takes more than 45 of them to fill the packet.
  p.git('checkout', '-q', '-b', 'wz/p-1/1'); p.ok(await p.wz('s', 'claim', 'p-1'));
  for (let i = 0; i < 60; i++) p.git('commit', '-q', '--allow-empty', '-m', `Step ${i}\n\nDecision (number ${i}): ${long}${i < 5 ? `\nFailed: way ${i}, ${long}` : ''}`);
  p.ok(await p.wz('s', 'claim', 'p-1', '--release')); p.git('checkout', '-q', 'main');
  const { text, tokens, leftOut } = p.ok(await p.run('p-1', '--dry')).data.packet;
  assert.ok(tokens < LIMIT && leftOut > 0, `${tokens} ${leftOut}`);
  assert.equal(sectionOf(text, 'Failed approaches').length, 5);
  assert.ok(sectionOf(text, 'Decisions').length < 60);
  assert.ok(sectionOf(text, 'Open criteria').length > 0);
});
