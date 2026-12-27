'use strict';
// R4-02: a session that ends early gets a handoff written from files, and the package can be continued.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject } = require('./run-project.js');

const FIELDS = ['Goal', 'Done, with evidence', 'Remaining', 'Next actions', 'Decisions and reasons', 'Traps'];
const LIMIT = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } };

test('T4-02 a session ends at three different points: each time a handoff is there, and the next session goes on in the same place', async t => {
  const p = await runProject(t, { packages: { 'p-1': { goal: 'State finished: a goal that looks like a report' } }, work: [
    {}, { files: { 'p-1/half.txt': 'half\n' }, keep: true }, { files: { 'p-1/a.txt': 'one\n' }, message: 'First part\n\nDecision: plain text, because nobody needs more\nTrap: the file ends with a line break' }, { files: { 'p-1/b.txt': 'two\n' } }] });
  const seen = [];
  async function early(session, code, exitCode) {
    p.be({ session });
    const r = await p.run(), text = p.handoffOf();
    assert.deepEqual([r.exitCode, r.errors[0].code, r.data.state, r.data.next, r.data.push], [exitCode, code, 'continue', 'session', null]);
    assert.deepEqual([...text.matchAll(/^## (.*)$/gm)].map(m => m[1]), FIELDS);
    assert.match(text, new RegExp(`^Branch: ${r.data.branch}\nCommit: ${r.data.commit}\nClaim: ${r.data.claimId}\nState: continue\n$`, 'm'));
    assert.match(text, /Stopped: The session did not finish/);
    assert.equal(p.claimed(), false, 'the package is free again');
    seen.push(r.data);
    return text;
  }
  // 1: before it did anything.
  await early({ end: null }, 'SESSION_NOT_FINISHED', 5);
  // 2: with a file that is not committed.
  assert.match(await early({ end: null }, 'SESSION_NOT_FINISHED', 5), /^- Not committed: p-1\/half\.txt$/m);
  // Nobody touched it since, so the next run takes it over. After a change by somebody else a person has to answer.
  const half = path.join(seen[1].worktree, 'p-1', 'half.txt');
  fs.writeFileSync(half, 'changed by hand\n');
  const no = await p.run();
  assert.deepEqual([no.exitCode, no.errors[0].code, p.agent.seen('session').length], [3, 'DIFFERENCE', 2]);
  fs.writeFileSync(half, 'half\n');
  // 3: after a commit, at the limit of the plan.
  const third = await early({ events: [LIMIT], end: null, exit: 1 }, 'SESSION_NOT_FINISHED', 6);
  for (const line of [/^- Commit [0-9a-f]{12}: First part$/m, /^- Decision: plain text, because nobody needs more \(/m, /^- Trap: the file ends with a line break \(/m]) assert.match(third, line);

  p.be({});
  const last = p.ok(await p.run()).data;
  assert.deepEqual([last.state, last.next, p.remoteHead(last.branch)], ['finished', 'nothing', last.commit]);
  assert.match(p.handoffOf(), /^- Criterion a1: works \(check:unit, clean copy of [0-9a-f]{12}\)$[\s\S]*^State: finished$/m);
  for (const d of seen) assert.deepEqual([d.branch, d.worktree], [last.branch, last.worktree]);
  assert.equal(new Set([...seen, last].map(d => d.session.id)).size, 4, 'each time a new session');
  // What the third session noted reaches the fourth, and what stopped it too.
  const input = p.agent.seen('session')[3].input;
  for (const part of ['plain text, because nobody needs more [reported; commit message', 'the file ends with a line break', 'First part [reported; Git', 'The run before this one stopped: The session did not finish']) assert.ok(input.includes(part), part);
  assert.equal(p.known(await p.wz(null, 'state'))['p-1'], 'verified');
});
