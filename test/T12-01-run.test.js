'use strict';
// R12-01 with a real `wz run`: what the run and the final check write down is enough for the outcome.
const test = require('node:test'), assert = require('assert');
const { runProject, NAME } = require('./run-project.js');
const { decide } = require('../core/decide.js');
const { load } = require('../core/profile.js');
const outcome = require('../core/outcome.js');
const { skill } = require('../core/skill.js');
const { sha256 } = require('../core/records.js');
const { version } = require('../package.json');

test('T12-01: a failed check, a second run, and the owner\'s yes', async t => {
  const p = await runProject(t, { packages: { 'p-1': { touches: ['p-1/**', 'broken-*'] } }, work: [{ files: { 'broken-a': 'x\n', 'p-1/a.txt': 'one\n' } }, { files: { 'broken-a': null, 'p-1/a.txt': 'two\n' } }] });
  assert.equal((await p.run()).exitCode, 1);
  const r = p.ok(await p.run());
  await decide({ project: NAME, type: 'change', name: 'p-1', commit: r.data.commit, level: 'ordinary', decision: 'accept', details: {} }, '');
  const { root = p.cwd, ...at } = await load(p.cwd), { outcomes: [o] } = await outcome.settle({ root, ...at, commit: at.target.commit, branch: 'main' });
  assert.deepEqual([o.attempts, o.repairs, o.refused, o.findings, o.failures.map(f => [f.class, f.what])], [2, 1, 0, 'unavailable', [['F3', 'unit']]]);
  assert.match(o.failures[0].fingerprint, /^[0-9a-f]{16}$/);
  assert.deepEqual(o.tokens, { input: 200, output: 40, cacheRead: 6, cacheWrite: 8 });
  assert.deepEqual(o.sessions.map(s => [s.step, s.outcome, s.agentVersion, s.wizzed, s.skills, s.packs, s.lessons]), Array(2).fill(['build', 'finished', '2.1.300', version, [{ name: 'build', sha256: sha256(skill('build')) }], [], []]));
});
