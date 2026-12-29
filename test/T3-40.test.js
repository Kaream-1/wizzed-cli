'use strict';
// R3-40: the plan starts from everything the owner names. Each source is read to its end or named; contradictions are named; questions are few and have a recommendation.
const test = require('node:test'), assert = require('assert');
const { sessions, draftProject } = require('./draft-project.js');

const code = c => e => { assert.equal(e.code, c, e.stack); return true; };
const state = p => JSON.parse(p.show('.wizzed/plan-draft.json'));

test('T3-40 a source that nobody can read is named and never counts as read', async t => {
  const p = await draftProject(t, { 'talk.md': 'A wish\n', 'scan.pdf': Buffer.from([0x25, 0xff, 0xfe, 0]), 'empty.txt': '\n' }), s = sessions();
  await p.draft(s, p.named);
  assert.deepEqual(state(p).sources.map(x => [x.name, x.gave, x.unread]).sort(), [['empty.txt', null, 'empty'], ['scan.pdf', null, 'no text'], ['talk.md', 'Wishes', null]]);
  assert.deepEqual(s.seen[0].sources, ['talk.md']); assert.match(s.seen[0].asked.task, /scan\.pdf: cannot be read/);
});

test('T3-40 a session that did not reach the last line has not read the source', async t => {
  const p = await draftProject(t), once = v => ({ ...v, sources: v.sources.map(x => ({ ...x, lastLine: 'Owner: no note may be lost.' })) });
  const s = sessions({ sources: ({ usual, n }) => n === 1 ? once(usual()) : usual() });
  await p.draft(s, p.named);
  assert.match(s.seen[1].asked.task, /not its last line/);
  const never = await draftProject(t), l = sessions({ sources: ({ usual }) => once(usual()) });
  await assert.rejects(never.draft(l, never.named), code('NO_VALID_ANSWER')); assert.equal(l.seen.length, 2);
});

test('T3-40 a folder counts with all its files, and two of the same name stay apart', async t => {
  const p = await draftProject(t, { 'a/talk.md': 'One\n', 'b/talk.md': 'Two\n' }), s = sessions();
  await p.draft(s, p.named); assert.deepEqual(s.seen[0].sources, ['2-talk.md', 'talk.md']);
  const q = await draftProject(t, { 'x/one.md': '1\n', 'x/.hidden/no.md': '2\n' }), f = sessions();
  await q.draft(f, [q.folder]); assert.equal(f.seen[0].sources.length, 1);
});

test('T3-40 contradictions and dropped ideas reach every later step', async t => {
  const p = await draftProject(t), s = sessions({ sources: ({ usual }) => ({ ...usual(), statements: [{ text: 'Print the notes', label: 'replaced', source: 'talk.md' }], contradictions: [{ what: 'Ten or twenty people', places: ['talk.md: ten', 'talk.md: twenty'], proposal: 'Twenty, said later' }] }) });
  await p.draft(s, p.named); await p.draft(s, [], { answers: p.answers });
  for (const x of s.seen.filter(y => /^(outline|questions|architecture|phase)/.test(y.name))) { assert.match(x.asked.task, /Ten or twenty people/, x.name); assert.match(x.asked.task, /\[replaced\] Print the notes/, x.name); }
  assert.equal(state(p).contradictions.length, 1);
});

test('T3-40 at most ten questions; the answers are a source of their own, an empty file is no yes', async t => {
  const many = v => ({ ...v, questions: Array.from({ length: 11 }, () => v.questions[0]) });
  const p = await draftProject(t), s = sessions({ questions: ({ usual, n }) => n === 1 ? many(usual()) : usual() });
  await p.draft(s, p.named); assert.match(s.seen.at(-1).asked.task, /at most 10 are allowed/);
  await p.draft(s, [], { answers: p.answers });
  assert.ok(s.seen.find(x => x.name === 'architecture').sources.includes('answers'));
  assert.ok(!p.show('.wizzed/plan-draft.json').includes('may take it back.'), 'the words of the answer stay on the device');
  await assert.rejects(p.draft(s, [], { answers: p.answers }), code('NO_QUESTIONS'));
  const q = await draftProject(t), e = sessions(); await q.draft(e, q.named); require('fs').writeFileSync(q.answers, '');
  assert.equal((await q.draft(e, [], { answers: q.answers })).state, 'ready');
  assert.ok(!e.seen.find(x => x.name === 'architecture').sources.includes('answers'));
});
