'use strict';
// R3-49: two new sessions read one phase without the sources and each other. Where they understand it differently, the text is corrected.
const test = require('node:test'), assert = require('assert');
const { sessions, draftProject, SPEC_FILE } = require('./draft-project.js');
const page = require('../core/product-plan-page.js'), looks = require('../core/product-plan-review.js');

const reword = ({ usual, write, read }, a, b) => { const v = usual(); write(SPEC_FILE, read(SPEC_FILE).replace(a, b)); return v; };
const whole = async (p, s) => { await p.draft(s, p.named); return p.draft(s, [], { answers: p.answers }); };
const unclear = { unclear: [{ place: 'R1-01', what: 'When it is kept', readings: ['at once', 'at the end'], points: [], review: null, suggestion: 'At once' }], setAside: [] };

test('T3-49 two builders see one phase and nothing else, and an unclear place is corrected', async t => {
  const p = await draftProject(t), s = sessions({ compare: () => unclear, repair: x => reword(x, 'A note is kept after', 'A note is kept at once, also after') });
  await whole(p, s);
  const both = s.seen.filter(x => x.name === 'understand');
  assert.equal(both.length, 2);
  for (const x of both) { assert.deepEqual(x.files, ['architecture.md', 'scope.md', 'specification.md']); assert.equal(x.asked.step, 'understand'); assert.match(x.asked.task, /Requirements: R1-01, R1-02, R1-03\n/); }
  assert.notEqual(both[0].asked.cwd, both[1].asked.cwd);
  assert.deepEqual(s.names().slice(-2), ['compare', 'repair the unclear places']);
  const r = await page.page(await p.at());
  assert.ok(r.data.reviewed && r.data.understood); assert.equal(r.data.findings.length, 0);
  assert.match(r.text, /After the understanding test the plan was corrected, and nobody looked again: R1-01/);
  assert.equal(r.data.advice.decision, 'accept');
});

test('T3-49 each point needs one place, and the report says what the review had missed', async t => {
  const ask = ({ usual, n }) => n === 1 ? { ...usual(), questions: [{ place: 'R1-01', question: 'When?', changesOutcome: true }] } : usual();
  const p = await draftProject(t), s = sessions({ understand: ask, repair: ({ usual }) => ({ answers: usual().answers.map(a => ({ ...a, done: 'stays' })) }), compare: ({ n }) => ({ unclear: n === 1 ? [] : [{ ...unclear.unclear[0], points: [1] }], setAside: [] }) });
  await whole(p, s);
  assert.match(s.seen.filter(x => x.name === 'compare')[1].asked.task, /the point 1 needs exactly one unclear place/);
  const [record] = looks.all('example-tool').filter(x => x.kind === 'understanding');
  assert.equal(record.findings[0].review, null);
  assert.equal(record.reviewed, true);
});

test('T3-49 a point that nobody would notice is set aside with its reason, and the record keeps it', async t => {
  const ask = ({ usual, n }) => n === 1 ? { ...usual(), questions: [{ place: 'R1-01', question: 'What of a name with a tab?', changesOutcome: true }] } : usual();
  const p = await draftProject(t), s = sessions({ understand: ask, compare: ({ n }) => ({ unclear: [], setAside: [{ point: n === 1 ? 2 : 1, why: 'Nobody types a tab' }] }) });
  await whole(p, s);
  assert.match(s.seen.filter(x => x.name === 'compare')[1].asked.task, /there is no point 2/);
  const [record] = looks.all('example-tool').filter(x => x.kind === 'understanding');
  assert.deepEqual([record.findings, record.setAside], [[], [{ place: 'R1-01', what: 'What of a name with a tab?', why: 'Nobody types a tab' }]]);
});

test('T3-49 a later phase is tested before it starts, once for the same words', async t => {
  const p = await draftProject(t), s = sessions(); await whole(p, s);
  const { understand } = require('../core/plan.js'), later = sessions({ compare: () => ({ ...unclear, unclear: [{ ...unclear.unclear[0], place: 'R2-01' }] }) }), at = await p.at();
  const first = await understand(at, '2', later.run), again = await understand(at, '2', later.run);
  assert.deepEqual(later.names(), ['understand', 'understand', 'compare']);
  assert.match(later.seen[0].asked.task, /Requirements: R2-01, R2-02\n/);
  assert.match(first.text, /1 unclear place\b[\s\S]*R2-01: When it is kept/); assert.equal(again.data.again, false); assert.deepEqual(again.data.findings, first.data.findings);
  await assert.rejects(understand(at, '9', later.run), { code: 'UNKNOWN_PHASE' });
  await assert.rejects(understand(at, 'two', later.run), { code: 'WRONG_USE' });
});
