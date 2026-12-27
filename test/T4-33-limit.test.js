'use strict';
// R4-33, the edges: a fourth change stops the package, a command that runs ends first, a compaction counts, and an agent can say nothing.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject } = require('./run-project.js');
const { EXIT, WzError } = require('../core/envelope.js');
const shared = require('../core/shared-claim.js');

const used = (tokens, content = []) => ({ type: 'assistant', message: { content, usage: { input_tokens: tokens } } });

test('T4-33 a package that needs a fourth change stops, and starts again only when its file has changed', async t => {
  const p = await runProject(t, { work: [{ own: true, say: [used(990_000)], stay: true }] }), r = await p.run();
  assert.deepEqual([r.exitCode, r.errors[0].code, r.data.state, r.data.next, r.data.push, p.agent.seen('session').length], [4, 'PACKAGE_TOO_LARGE', 'continue', 'session', null, 4]);
  assert.match(p.handoffOf(), /^- Stopped: .*full 4 times.*\(PACKAGE_TOO_LARGE\)$/m);
  assert.equal(p.claimed(), false);
  const again = await p.run();
  assert.deepEqual([again.exitCode, again.errors[0].code, p.agent.seen('session').length], [4, 'PACKAGE_TOO_LARGE', 4]);
  p.commit(p.packageFiles({ 'p-1': { goal: 'Only half of it' } }), 'smaller'); p.git('push', '-q', 'origin', 'main');
  assert.equal(p.ok(await p.run('p-1', '--dry')).data.next, 'session');
});

test('T4-33 a package that another device took over meanwhile gets no further session', async t => {
  const { guard } = shared; t.after(() => { shared.guard = guard; });
  shared.guard = async () => { throw new WzError(EXIT.refused, 'CLAIM_LOST', 'p-1 was taken over'); };
  const p = await runProject(t, { work: [{ own: true, say: [used(990_000)], stay: true }] }), r = await p.run();
  assert.deepEqual([r.exitCode, r.errors[0].code, p.agent.seen('session').length, p.remoteBranches(), (await p.entries()).filter(e => e.key?.startsWith('change@')).length], [EXIT.refused, 'CLAIM_LOST', 1, [], 0]);
});

test('T4-33 the command that runs may end first, and what it wrote is saved', async t => {
  const shell = { type: 'tool_use', id: '1', name: 'Bash', input: { command: 'git status' } };
  const p = await runProject(t, { work: [
    { say: [used(800_000, [shell]), 4000, { files: { 'p-1/late.txt': 'late\n' } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', content: '' }] } }], stay: true }, { files: { 'p-1/a.txt': 'one\n' } }] });
  p.git('config', 'user.name', 'owner'); p.git('config', 'user.email', 'owner@example.invalid');
  const r = p.ok(await p.run()).data;
  assert.deepEqual([r.state, r.changes, p.git('show', `${r.commit}:p-1/late.txt`)], ['finished', 1, 'late']);
  assert.deepEqual((await p.entries()).find(e => e.action === 'activity').result.programs, [{ name: 'git', check: null, exitCode: 0 }]);
});

test('T4-33 an announced compaction is a change of session, too', async t => {
  const p = await runProject(t, { work: [{ own: true, say: [used(100_000), { type: 'system', subtype: 'status', status: 'compacting' }], stay: true }, { files: { 'p-1/b.txt': 'two\n' } }] }), r = p.ok(await p.run()).data;
  assert.deepEqual([r.state, r.changes], ['finished', 1]);
  assert.match((await p.entries()).find(e => e.key === 'change@1').result.reason, /shortens its conversation/);
});

test('T4-33 an agent that does not report its context: the time limit counts, and the run says so', async t => {
  const p = await runProject(t), r = p.ok(await p.run());
  assert.deepEqual([r.data.state, r.data.changes, r.warnings.filter(w => /^(CONTEXT|CHECKPOINT)/.test(w.code)).map(w => w.code)], ['finished', 0, ['CONTEXT_UNKNOWN']]);
  assert.match(r.warnings.find(w => w.code === 'CONTEXT_UNKNOWN').message, /only the limit of 90 minutes counted/);
  assert.equal((await p.entries()).find(e => e.action === 'activity').result.contextPercent, 'unavailable');
  assert.ok(fs.existsSync(path.join(r.data.worktree, 'p-1', 'a.txt')));
});
