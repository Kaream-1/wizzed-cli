'use strict';
// R3-43, R3-44: the page of a product plan, and the owner's answer to exactly this plan.
const test = require('node:test'), assert = require('assert');
const { sessions, draftProject, SPEC_FILE } = require('./draft-project.js');
const page = require('../core/product-plan-page.js');
const terminal = require('../core/terminal.js');

const code = c => e => { assert.equal(e.code, c, e.stack); return true; };
const reword = ({ usual, write, read }, a, b) => { const v = usual(); write(SPEC_FILE, read(SPEC_FILE).replace(a, b)); return v; };
const whole = async (p, s) => { await p.draft(s, p.named); return p.draft(s, [], { answers: p.answers }); };
const person = async (t, yes, work) => {
  const had = { ...terminal }; t.after(() => Object.assign(terminal, had));
  Object.assign(terminal, { required: () => {}, tell: () => {}, agrees: async () => yes });
  return work();
};
test('T3-43 the page names what the owner needs, with its place', async t => {
  const p = await draftProject(t), s = sessions(); await whole(p, s);
  const { text, data } = await page.page(await p.at());
  for (const w of [/You do not have to read the whole plan/, /Phase 1: Keeping/, /Decisions that only you can make: 1/, /O1: Who may take a share back\?.*1 requirement waits \(docs\/plan\/scope\.md:\d+\)/, /A1: One file is fast enough\. Tested by WP1\.01/, /Phase 1: 3 work packages for 3 requirements/, /This is no promise of time/, /Nothing starts by itself/]) assert.match(text, w);
  assert.equal(data.branch, 'wz/plan-draft'); assert.ok(text.split('\n').length < 80);
});

test('T3-43 accept counts for exactly this commit; an agent cannot give it', async t => {
  const p = await draftProject(t), s = sessions(), r = await whole(p, s);
  await assert.rejects(page.answer(await p.at(), { decide: 'accept' }), e => e.exitCode === 3);
  await person(t, true, async () => {
    const done = await page.answer(await p.at(), { decide: 'accept' });
    assert.equal(done.data.decision.type, 'plan'); assert.equal(done.data.decision.commit, r.commit);
  });
  assert.equal((await p.draft(s)).state, 'accepted');
});

test('T3-43 a return is worked in and looked at again; a no lets the plan rest', async t => {
  const p = await draftProject(t), s = sessions({ repair: x => reword(x, 'A note is kept', 'Every note is kept') }); await whole(p, s);
  await person(t, true, async () => {
    await assert.rejects(page.answer(await p.at(), { decide: 'return' }), code('WRONG_USE'));
    await page.answer(await p.at(), { decide: 'return', reason: 'incomplete: say that every note is kept' });
    const count = s.seen.length;
    assert.equal((await p.draft(s)).state, 'ready');
    assert.deepEqual(s.names().slice(count), ['repair what the owner sent back', 'review']);
    assert.match(s.seen[count].asked.task, /say that every note is kept/);
    const now = await page.page(await p.at()); assert.ok(now.data.reviewed && now.data.understood); assert.equal(now.data.decided, null);
    await page.answer(await p.at(), { decide: 'reject', reason: 'not-wanted' });
  });
  await assert.rejects(p.draft(s), code('DRAFT_REJECTED'));
});

test('T3-43 a plan with a fault cannot be accepted, and one that nobody looked at only with a reason', async t => {
  const p = await draftProject(t), s = sessions(); await whole(p, s);
  await person(t, true, async () => {
    p.git('checkout', '-q', 'wz/plan-draft'); p.commit({ [SPEC_FILE]: p.show(SPEC_FILE).replace('One store', 'One small store') });
    await assert.rejects(page.answer(await p.at(), { decide: 'accept' }), code('REASON_NEEDED'));
    p.commit({ [SPEC_FILE]: p.show(SPEC_FILE).replace('| Two accounts |', '| – |') });
    await assert.rejects(page.answer(await p.at(), { decide: 'accept', reason: 'I know it' }), code('PLAN_REFUSED'));
  });
});
