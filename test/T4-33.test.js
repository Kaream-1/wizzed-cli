'use strict';
// R4-33: a full context is a planned change of session. The package goes on, and nothing that is finished is done twice.
const { test } = require('node:test'), assert = require('assert');
const { runProject } = require('./run-project.js');
const { session: { contextShare, mostChanges } } = require('../schema/defaults.json');

const used = (tokens, content = []) => ({ type: 'assistant', message: { content, usage: { input_tokens: tokens } } });
const PARTS = ['one', 'two', 'three', 'four'], passes = code => [process.execPath, '-e', code];

test('T4-33 a package that needs two changes of session ends with every criterion met, and no finished part is done twice', async t => {
  assert.deepEqual([contextShare, mostChanges], [70, 3]);
  const p = await runProject(t, {
    packages: { 'p-1': { acceptance: [{ id: 'a1', statement: 'nothing is broken', proof: 'check:unit' }, { id: 'a2', statement: 'all four parts are there', proof: 'check:whole' }] } },
    // "whole" is no fast check: it looks at the finished package.
    change: q => { q.checks = [['unit', 'fast', 'process.exit(require("fs").existsSync("p-1/broken") ? 1 : 0)'], ['whole', 'full', `process.exit(${JSON.stringify(PARTS)}.every(f => require("fs").existsSync("p-1/" + f)) ? 0 : 1)`]].map(([id, stage, code]) => ({ ...q.checks[0], id, stage, run: passes(code) })); },
    work: [
      // Commits one part, and leaves another one that passes the fast checks.
      { files: { 'p-1/one': '1' }, message: 'Part one\n\nDecision: numbers as text', say: [{ files: { 'p-1/two': '2' } }, used(300_000), used(710_000)], stay: true },
      // Leaves something that does not pass.
      { files: { 'p-1/three': '3', 'p-1/broken': '' }, keep: true, say: [used(900_000)], stay: true },
      { files: { 'p-1/broken': null, 'p-1/four': '4' }, message: 'Parts three and four', say: [used(200_000)] },
    ] });
  p.git('config', 'user.name', 'owner'); p.git('config', 'user.email', 'owner@example.invalid'); // For the commit that wz makes with the name of the owner.
  const all = p.ok(await p.run()), r = all.data, entries = await p.entries(), notes = action => entries.filter(e => e.action === action), seen = p.agent.seen('session');
  assert.deepEqual([r.state, r.changes, seen.length, all.warnings.filter(w => /^(CONTEXT|CHECKPOINT|UNCOMMITTED)/.test(w.code))], ['finished', 2, 3, []]);
  assert.deepEqual(notes('session-start').filter(e => e.phase === 'result' && e.result.step === 'build').map(e => [e.result.outcome, e.exitCode]), [['changed', 0], ['changed', 0], ['finished', 0]], 'a change is no failure');
  assert.deepEqual(entries.filter(e => e.key.startsWith('change@')).map(e => [e.key, e.result.reason, e.result.committed]), [['change@1', 'its context is 71 % full', true], ['change@2', 'its context is 90 % full', false]]);
  assert.deepEqual(notes('activity').map(e => e.result.contextPercent), [71, 90, 20]);
  assert.match(p.asked.join('\n'), /ended in order: its context is 71 % full\. Change 1 of at most 3/);
  // Each part came with exactly one commit.
  const added = p.git('log', '--diff-filter=AM', '--name-only', '--format=', `main..${r.branch}`).split('\n').filter(Boolean).sort();
  assert.deepEqual(added, ['p-1/four', 'p-1/one', 'p-1/three', 'p-1/two']);
  // Order: checkpoint, end of the session, fast checks, handoff, the next session. The recovery looks again, and writes only if somebody else
  // changed something, which nobody did here. A new conversation each time.
  const first = entries.findIndex(e => e.action === 'session-start' && e.phase === 'result'), second = entries.findIndex((e, i) => i > first && e.action === 'session-start');
  assert.ok(entries.slice(0, first).some(e => e.action === 'checkpoint' && e.phase === 'result'), 'saved while the session still ran');
  assert.deepEqual(entries.slice(first + 1, second).filter(e => e.phase !== 'intent' && e.action !== 'checkpoint').map(e => `${e.action} ${e.key.split('@')[0]}`).map(l => l.replace(/^activity .*/, 'activity')), ['activity', 'check worktree', 'record change', 'record handoff', 'record packet']);
  assert.equal(new Set(seen.map(s => s.words[s.words.indexOf('--session-id') + 1])).size, 3);
  // What the next session is told comes from Git and evidence, not from the conversation.
  for (const part of ['Part one [reported; Git', 'numbers as text [reported', '## Next step']) assert.ok(seen[1].input.includes(part), part);
  assert.ok(seen[2].input.includes('Files that are not committed') && seen[2].input.includes('p-1/broken'), 'what did not pass stayed in the worktree');
});
