'use strict';
// R3-43: before the owner sees a plan, a session that did not write it compares it with the owner's sources.
const test = require('node:test'), assert = require('assert');
const { sessions, draftProject, SPEC_FILE } = require('./draft-project.js');
const page = require('../core/product-plan-page.js');

const finding = more => ({ kind: 'missing', file: 'plan/docs/plan/scope.md', line: 1, source: 'talk.md', claim: 'Reading by others is missing', why: 'The talk asks for it', suggestion: 'Add it', ...more });
const reword = ({ usual, write, read }, a, b) => { const v = usual(); write(SPEC_FILE, read(SPEC_FILE).replace(a, b)); return v; };
const whole = async (p, s) => { await p.draft(s, p.named); return p.draft(s, [], { answers: p.answers }); };

test('T3-43 the reviewer gets the sources and the plan, and no notes of the authors', async t => {
  const p = await draftProject(t), s = sessions(); await whole(p, s);
  const { files, asked } = s.seen.find(x => x.name === 'review');
  assert.deepEqual(files, ['plan/docs/plan/scope.md', 'plan/docs/plan/specification.md', 'sources/answers', 'sources/talk.md']);
  assert.equal(asked.rights, 'read'); assert.ok(!asked.task.includes('Statements of the owner'));
});

test('T3-43 findings are repaired and looked at again; after two rounds they stand on the page', async t => {
  const p = await draftProject(t), s = sessions({ review: ({ usual }) => ({ ...usual(), findings: [finding()] }), repair: x => reword(x, 'A note is kept', 'Every note is kept') });
  await whole(p, s);
  assert.deepEqual(s.names().slice(6, 9), ['review', 'repair the findings of the review', 'review']);
  assert.equal(s.names().filter(n => n === 'review').length, 2);
  const r = await page.page(await p.at());
  assert.equal(r.data.findings.length, 1); assert.match(r.text, /Findings that remain: 1/); assert.equal(r.data.advice.decision, null);
});

test('T3-43 an answer that cannot be right is asked for again', async t => {
  const p = await draftProject(t), s = sessions({ review: ({ usual, n }) => n === 1 ? { read: [], notChecked: [], findings: [finding({ line: 9999 }), finding({ source: null })] } : usual() });
  await whole(p, s);
  const again = s.seen.filter(x => x.name === 'review')[1].asked.task;
  for (const w of [/has no line 9999/, /needs its source/, /talk\.md stands neither/]) assert.match(again, w);
});
