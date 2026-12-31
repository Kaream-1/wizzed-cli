'use strict';
// R3-63: a signed commission is also the owner's yes to the product plan, if the page of the plan would advise that yes. With `showPlanFirst`, with a
// finding that remains, or without a commission that counts, the plan waits for the owner.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { sessions, draftProject } = require('./draft-project.js');
const { full, made, json, FILE, CONTRACT } = require('./commission-project.js');
const { acceptPlan } = require('../core/commission-work.js');
const { approvals, decisions } = require('../core/approval.js');
const { planCommand } = require('../core/plan.js');
const steps = require('../core/steps.js');
const { status } = require('../core/product-plan-status.js');
const { here } = require('./owner.js');
const { NAME } = require('./state-project.js');

const finding = { kind: 'missing', file: 'plan/docs/plan/scope.md', line: 1, source: 'talk.md', claim: 'Nobody can undo', why: 'The owner said it', suggestion: 'Add it' };
// A plan that was drafted, reviewed and understood, in a project whose owner signed the commission.
async function planned(t, { change, sign = true, say } = {}) {
  const p = await draftProject(t), commit = p.commit({ 'README.md': 'the brief\n', [FILE]: json(full(change)) }), s = sessions(say);
  if (sign) {
    const place = path.join(p.home, '.wizzed', 'records', 'decisions', NAME);
    fs.mkdirSync(place, { recursive: true });
    fs.writeFileSync(path.join(place, '1.json'), json({ schemaVersion: 1, type: 'mandate', project: NAME, package: null, commit, class: null, decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '', at: '2026-12-29T10:00:00.000Z', secondsOnPage: 40, details: { commission: 'com-1' } }));
  }
  await p.draft(s, p.named);
  const r = await p.draft(s, [], { answers: p.answers });
  assert.equal(r.state, 'ready');
  return { ...p, s, drafted: r.commit, signature: commit, go: async () => planCommand.run({ words: [], options: { draft: true }, cwd: p.cwd }) };
}

test('T3-63 the commission is the yes to the product plan, the owner can take it back, and no decision is invented', async t => {
  const p = await planned(t), r = await p.go(), [step, ...more] = await steps.all(NAME);
  assert.deepEqual([r.data.commission.taken, step.kind, step.allowedBy, step.commit, step.signature, more], [true, 'plan', 'com-1', p.drafted, p.signature, []]);
  assert.deepEqual(step.details.openDecisions, ['O1'], 'what only the owner can decide stays open');
  assert.match(step.details.page, /10 {2}Accept this plan\?/); assert.match(r.text, /Decided already: accept, .*by wz under the commission com-1\. You can still return it.*Accepted under the commission com-1/s);
  assert.deepEqual((await decisions(NAME)).map(d => d.type), ['mandate']);
  assert.match((await p.go()).text, /This plan is accepted already/); assert.equal((await steps.all(NAME)).length, 1, 'once for each commit');
  p.git('merge', '-q', '--no-ff', '-m', 'the plan', 'wz/plan-draft');
  assert.equal((await status(await p.at())).approved, true);
  here(t);
  await planCommand.run({ words: [], options: { decide: 'return', reason: 'incomplete: more' }, cwd: p.cwd });
  assert.match((await status(await p.at())).why.join(), /took the yes back/);
});

for (const [title, options, why] of [
  ['with showPlanFirst the plan waits', { change: c => { c.showPlanFirst = true; } }, /want to see it first/],
  ['without a signature nothing is accepted', { sign: false }, /does not count: no decision of the owner accepts it/],
  ['a finding that remains waits for the owner', { say: { review: ({ usual }) => ({ ...usual(), findings: [finding] }) } }, /Look at the findings/],
]) test(`T3-63 ${title}`, async t => {
  const p = await planned(t, options), r = await acceptPlan(await p.at());
  assert.equal(r.taken, false); assert.match(r.why, why); assert.deepEqual(await steps.all(NAME), []);
});

test('T3-63 a yes under a commission does not stand in for the look that the owner wanted first', async t => {
  const p = await planned(t); await acceptPlan(await p.at());
  p.git('merge', '-q', '--no-ff', '-m', 'the plan', 'wz/plan-draft');
  p.commit({ [FILE]: json(full(c => { c.showPlanFirst = true; })), [CONTRACT]: json(made()) });
  assert.match((await approvals(await p.at())).commission.planFirst.join(), /no decision of the owner accepts it/);
});
