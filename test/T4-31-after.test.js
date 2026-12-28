'use strict';
// R4-31 with whole runs: wz is ended by force, and what its session had not committed comes back.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject } = require('./run-project.js');
const { fakeAgent } = require('./fake-agent.js');
const { capture } = require('../core/process.js');
const session = require('../core/session.js');
const watching = require('../core/watch.js');

test('T4-31 a session that ends while a checkpoint is made does not cut it off', async t => {
  const agent = fakeAgent(t), codes = [], { every, look } = watching.LIMITS;
  t.after(() => Object.assign(watching.LIMITS, { every, look }));
  Object.assign(watching.LIMITS, { every: 1, look: 20 });
  // Each save takes longer than the whole session.
  const save = async () => { codes.push((await capture([process.execPath, '-e', 'setTimeout(() => {}, 3000)'], { cwd: agent.cwd })).exitCode); return { tree: null, whole: true }; };
  const r = await session.run(agent.options({ beside: asked => watching.watch({ ...asked, save }) }));
  assert.deepEqual([r.outcome, r.seen.faults, codes.length > 1, codes.every(c => c === 0)], ['finished', [], true, true], codes.join());
});

test('T4-31 wz is ended by force and the worktree is lost: the files come back from the checkpoint, and it is never pushed', async t => {
  const half = 'half, and nobody committed it\n', p = await runProject(t, { work: [{ files: { 'p-1/half.txt': half }, keep: true, until: 'saved', end: true }, { files: { 'p-1/rest.txt': 'rest\n' } }] });
  await p.runApart({ TEST_EVERY: '300' });
  const [ref, ...more] = p.git('for-each-ref', '--format=%(refname)', 'refs/wizzed/').split('\n'), place = (await p.entries()).find(e => e.action === 'worktree' && e.phase === 'result').result.place;
  assert.deepEqual([more, p.git('show', `${ref}:p-1/half.txt`)], [[], half.trim()]);
  // As long as the worktree has other files, two states of one file are a question, and the checkpoint is only offered.
  fs.writeFileSync(path.join(place, 'p-1', 'half.txt'), 'changed by hand\n');
  const other = p.ok(await p.run('p-1', '--dry'));
  assert.match(other.text, /^Saved: .* holds other files\. Compare: git diff [0-9a-f]{40}$/m);
  assert.match(other.data.packet.text, /^## Checkpoint\n- Files as they were at .*The files here are others/m);

  fs.rmSync(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  // Outputs of sessions, and what a wz left that was ended while it saved, go after 30 days.
  const old = [p.at('state', 'sessions', 'old', 'output'), p.at('state', 'conversations', 'old', 'conversation.md'), p.at('state', 'runs', 'old.index')], young = p.at('state', 'runs', 'young.index'), long = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
  for (const f of [...old, young]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); }
  for (const f of [path.dirname(old[0]), path.dirname(old[1]), old[2]]) fs.utimesSync(f, long, long);
  const r = p.ok(await p.run()).data;
  assert.deepEqual([...old, young].map(f => fs.existsSync(f)), [false, false, false, true]);
  assert.match(p.asked.join('\n'), /^Saved: .* brings back the files that were not committed$/m);
  assert.match(p.agent.seen('session')[1].input, /^## Checkpoint\n- Files as they were at .*They lie here now, not committed/m);
  assert.deepEqual([r.state, p.git('show', `${r.commit}:p-1/half.txt`), p.git('show', `${r.commit}:p-1/rest.txt`)], ['finished', half.trim(), 'rest']);
  assert.deepEqual(p.remoteBranches(), [r.branch]);
  assert.equal(require('./helpers.js').git(p.bare, 'for-each-ref', '--format=%(refname)', 'refs/wizzed/'), '', 'never pushed');
});
