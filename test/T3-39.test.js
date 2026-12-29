'use strict';
// R3-39: a new product gets one plan of the whole product, written step by step on a branch. One objective gets one only if the owner asks, and a small task none.
const test = require('node:test'), assert = require('assert');
const { check } = require('../core/product-plan-check.js');
const objectives = require('../core/objectives.js');
const { read } = require('../core/product-plan.js');
const workflow = require('../core/workflow.js');
const { sessions, draftProject, SCOPE_FILE, SPEC_FILE } = require('./draft-project.js');

const STEPS = ['sources', 'outline', 'questions', 'architecture', 'phase 1', 'phase 2', 'review', 'understand', 'understand', 'compare'];
const code = c => e => { assert.equal(e.code, c, e.stack); return true; };

test('T3-39 a product: questions first, then the whole plan without a fault', async t => {
  const p = await draftProject(t), s = sessions(), before = p.git('status', '--porcelain');
  const first = await p.draft(s, p.named);
  assert.equal(first.state, 'questions'); assert.deepEqual(s.names(), STEPS.slice(0, 3));
  assert.equal((await p.draft(s)).state, 'questions', 'without answers nothing goes on'); assert.equal(s.seen.length, 3);
  const r = await p.draft(s, [], { answers: p.answers });
  assert.equal(r.state, 'ready'); assert.deepEqual(s.names(), STEPS);
  const at = await p.at(), plan = await read(await objectives.atCommit(at.root, r.commit, 'draft'), at.profile);
  assert.deepEqual(check(plan).errors, []); assert.deepEqual([...plan.phases.keys()], [1, 2]);
  assert.equal(p.git('status', '--porcelain'), before, 'the worktree is not touched');
  assert.equal(p.git('rev-list', '--count', 'main..wz/plan-draft'), '10');
  assert.ok(!p.git('ls-tree', '-r', '--name-only', 'wz/plan-draft').includes('talk.md'), 'no source goes into the repository');
  assert.equal((await p.draft(s)).state, 'ready'); assert.equal(s.seen.length, STEPS.length, 'a finished draft starts no session');
});

for (const [size, name] of [['objective', 'one objective'], ['package', 'one small task']]) test(`T3-39 ${name} gets no product plan`, async t => {
  const p = await draftProject(t), s = sessions({ sources: ({ usual }) => ({ ...usual(), size }) });
  assert.equal((await p.draft(s, p.named)).state, 'too-small'); assert.deepEqual(s.names(), ['sources']);
  if (size === 'objective') { assert.equal((await p.draft(s, [], { whole: true })).state, 'questions'); assert.deepEqual(s.names(), STEPS.slice(0, 3)); }
});

test('T3-39 an interruption loses one step, and the next call goes on', async t => {
  const p = await draftProject(t), broken = sessions({ architecture: () => ({ outcome: 'stopped', exitCode: 6, reason: 'the limit' }) });
  await p.draft(broken, p.named);
  await assert.rejects(p.draft(broken, [], { answers: p.answers }), code('DRAFT_STOPPED'));
  const s = sessions();
  assert.equal((await p.draft(s)).state, 'ready', 'the answers were kept');
  assert.deepEqual(s.names(), STEPS.slice(3));
});

test('T3-39 only files of the plan are taken over', async t => {
  const p = await draftProject(t), s = sessions({ outline: ({ usual, write }) => { write('src/evil.js', 'x'); write('wizzed.json', '{}'); return usual(); } });
  await p.draft(s, p.named);
  assert.deepEqual(p.git('diff', '--name-only', 'main', 'wz/plan-draft').split('\n').sort(), ['.wizzed/plan-draft.json', SCOPE_FILE]);
});

test('T3-39 a faulty plan is repaired before anybody looks at it', async t => {
  let bad;
  const p = await draftProject(t), s = sessions({ 'phase 2': ({ usual, write, read: r }) => { const v = usual(); bad = r(SPEC_FILE); write(SPEC_FILE, bad.replace('| Two accounts |', '| – |')); return v; },
    repair: ({ usual, write, asked }) => { assert.match(asked.task, /R2-01 has no test/); write(SPEC_FILE, bad); return usual(); } });
  await p.draft(s, p.named); await p.draft(s, [], { answers: p.answers });
  assert.deepEqual(s.names().slice(5, 8), ['phase 2', 'repair faults of the check', 'review']);
});

test('T3-39 the first phase brings the journeys, in a form that the session is shown whole', async t => {
  const p = await draftProject(t), { readFileSync, rmSync } = require('fs'), file = asked => require('path').join(asked.cwd, 'journeys.json');
  let kept;
  const s = sessions({ 'phase 1': ({ usual, asked, write, n }) => { if (n === 2) { write('journeys.json', kept); return { done: true, open: [] }; } const v = usual(); kept = readFileSync(file(asked), 'utf8'); rmSync(file(asked)); return v; } });
  await p.draft(s, p.named); await p.draft(s, [], { answers: p.answers });
  const [first, second] = s.seen.filter(x => x.name === 'phase 1').map(x => x.asked.task);
  require('../core/schema-check.js').parse('journeys', /^\{ ?"schemaVersion".*$/m.exec(first)[0], 'the example');
  assert.match(second, /journeys\.json was not written/); assert.match(p.show('journeys.json'), /Keep a note/);
});

test('T3-39 what is refused', async t => {
  const p = await draftProject(t), s = sessions();
  await assert.rejects(p.draft(s), code('NO_SOURCES'));
  await assert.rejects(p.draft(s, [], { answers: p.answers }), code('NO_SOURCES'));
  await assert.rejects(p.draft(s, ['nowhere']), code('NOT_FOUND'));
  await p.draft(s, p.named);
  await assert.rejects(p.draft(s, [p.answers]), code('OTHER_SOURCES'));
  p.git('checkout', '-q', 'wz/plan-draft');
  await assert.rejects(p.draft(s), code('DRAFT_CHECKED_OUT'));
  p.git('checkout', '-q', 'main'); p.commit({ [`${SCOPE_FILE}`]: '# A plan\n' });
  await assert.rejects(p.draft(s), code('SECOND_PLAN'));
});

test('T3-39 the workflow "product" is valid and names its steps in order', () => {
  const w = workflow.load('product');
  assert.deepEqual(w.steps.map(x => x.id), ['sources', 'outline', 'questions', 'architecture', 'phases', 'check', 'review', 'understand', 'yours', 'work']);
  assert.ok(workflow.list().includes(w.steps.at(-1).run));
});
