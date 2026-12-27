'use strict';
// R3-45: objectives come from the product plan. What is proven, in work and open is worked out from evidence, never typed in.
const test = require('node:test'), assert = require('assert');
const { objectiveProject, contract, plan: objectivePlan, pack, criterion, goals, json, ID, CONTRACT, PLAN, GOALS } = require('./objective-project.js');
const { build } = require('./plan-project.js');

// Phase 1 has R1-01 to R1-03. The objective fulfils the first two, one by a check and one by the owner.
const agreed = (change = () => {}) => contract(c => {
  c.phase = '1';
  c.acceptance = [{ id: 'a1', statement: 'Notes are kept', proof: 'check:unit', requirements: ['R1-01'] }, { id: 'a2', statement: 'A damaged file is named', proof: 'owner', requirements: ['R1-02'] }];
  change(c);
});
const planned = commit => objectivePlan(p => {
  p.contractCommit = commit;
  p.milestones = [{ id: 'm1', title: 'All', covers: ['a1', 'a2'], detail: 'full', packages: [pack('obj-1-p1', { acceptance: [criterion('a1')], source: 'R1-01' })] }];
});

test('T3-45 finish one objective of a sample plan: the status is right at each step', async t => {
  const p = await objectiveProject(t), { files } = await build();
  const status = async () => { const r = p.ok(await p.wz(null, 'plan', '--status')), f = r.data.phases[0]; return { said: [f.proven, f.inWork, f.open, f.withoutObjective].map(l => l.join(' ')), ended: f.ended, codes: r.warnings.map(w => w.code), r }; };
  const first = p.commit({ ...files, [GOALS]: json(goals), [CONTRACT]: json(agreed()) });
  p.commit({ [PLAN]: json(planned(first)) });
  p.decide(first);
  assert.deepEqual((await status()).said, ['', '', 'R1-01 R1-02', 'R1-03']);

  // The package is built and proven, but not yet in the target branch.
  const { branch } = await p.work('obj-1-p1', { files: { 'src/export/a.txt': 'one\n' }, merge: false });
  p.git('checkout', '-q', 'main');
  assert.deepEqual((await status()).said, ['', 'R1-01', 'R1-02', 'R1-03']);
  p.git('merge', '-q', '--no-ff', '-m', 'Merge', branch);
  const merged = await status();
  assert.deepEqual([merged.said, merged.ended, merged.codes], [['R1-01', '', 'R1-02', 'R1-03'], false, []]);
  assert.deepEqual([merged.r.data.finished, merged.r.data.start], [['WP1.01'], ['WP2.01', 'WP1.02', 'WP1.03']], 'its package of the product plan is finished, and others can start');

  // Only the owner's yes to the milestone proves the other item. Then the phase is at its end, and what no objective covered is named.
  p.decide(p.git('rev-parse', 'HEAD'), { type: 'milestone', details: { objective: ID, milestone: 'm1' } });
  const ended = await status();
  assert.deepEqual([ended.said, ended.ended], [['R1-01 R1-02', '', '', 'R1-03'], true]);
  assert.deepEqual(ended.r.warnings.map(w => w.message), ['Phase 1 is at its end, and no objective covers R1-03']);

  // Nothing stays proven by itself: the files change after the proof.
  p.commit({ 'src/export/a.txt': 'two\n' });
  const after = await status();
  assert.deepEqual([after.said, after.ended], [['R1-02', 'R1-01', '', 'R1-03'], false]);
});

test('T3-45 a contract without the owner\'s yes proves nothing, whatever it says', async t => {
  const p = await objectiveProject(t), { files } = await build();
  const first = p.commit({ ...files, [CONTRACT]: json(agreed()) });
  p.commit({ [PLAN]: json(planned(first)) });
  await p.work('obj-1-p1', { files: { 'src/export/a.txt': 'one\n' } });
  const { data } = p.ok(await p.wz(null, 'plan', '--status'));
  assert.deepEqual([data.phases[0].proven, data.phases[0].open], [[], ['R1-01', 'R1-02']]);
});

test('T3-45 an item without a requirement is named at once, and so is a contract that does not fit to the plan', async t => {
  const p = await objectiveProject(t), { files } = await build();
  p.commit(files);
  const said = async change => { p.write({ [CONTRACT]: json(agreed(c => { c.approved = false; change(c); })) }); const r = await p.check(ID); return [r.exitCode, [...r.errors, ...r.warnings].map(e => e.code).filter(c => !['NO_PLAN', 'NO_GOAL'].includes(c)), r]; };
  const [exit, codes, r] = await said(c => { delete c.acceptance[1].requirements; });
  assert.deepEqual([exit, codes], [0, ['ITEM_WITHOUT_REQUIREMENT']]);
  assert.match(r.warnings.map(w => w.message).join('\n'), /obj-1: the acceptance item a2 names no requirement of the product plan: "A damaged file is named"/);
  assert.deepEqual((await said(c => { c.phase = '7'; c.acceptance[0].requirements = ['R1-09']; })).slice(0, 2), [1, ['UNKNOWN_PHASE', 'UNKNOWN_REQUIREMENT']]);
  assert.deepEqual((await said(c => { delete c.phase; })).slice(0, 2), [0, ['NO_PHASE']]);
});
