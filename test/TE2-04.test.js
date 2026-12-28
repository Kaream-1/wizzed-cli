'use strict';
// E2-04: a diagnose session gets the history, but must state its own cause with evidence. A theory of an earlier session is not enough.
const { test } = require('node:test'), assert = require('assert');
const { runProject } = require('./run-project.js');
const { shell, diagnosis, codes, counted } = require('./failures.js');

const packages = { 'p-1': { touches: ['**'] } };
const work = [{ files: { 'broken-1': 'x', 'p-1/a.txt': '1' }, message: 'One\n\nFailed: the disk is full, so the check cannot write' }, { files: { 'p-1/a.txt': '2' } }, { files: { 'broken-1': null } }];
const THEORY = { cause: 'The disk is full', approach: 'Free some space' };
// Three ways to take over the theory of the first session, and one that names a place which does not exist.
const WRONG = {
  'it ran nothing': [diagnosis({ ...THEORY, command: 'df', evidence: '100%' }, []), /the command was not run in this session/],
  'it names another command than the one it ran': [diagnosis({ ...THEORY, command: 'df -h', evidence: '100%' }, shell('git status', 'clean')), /the command was not run in this session/],
  'the command ran and printed something else': [diagnosis({ ...THEORY, command: 'df', evidence: '100%' }, shell('df', '/dev/sda1 12%')), /"evidence" is not what that command printed/],
  'the place does not exist': [diagnosis({ ...THEORY, path: 'disk.js' }), /there is no file disk\.js/],
};

for (const [name, [wrong, why]] of Object.entries(WRONG)) test(`TE2-04 a wrong theory is refused: ${name}`, async t => {
  const p = await runProject(t, { packages, work, agent: { diagnose: [wrong, diagnosis()] } });
  assert.deepEqual([p.ok(await p.run()).data.state, counted(p)], ['finished', [3, 1, 2]]);
  const [first, second] = p.agent.seen('diagnose'), built = p.agent.seen('session')[2].input;
  // It gets the history, and the theory only as something that somebody said.
  assert.match(first.input, /Attempt 1 failed: The final check[\s\S]*Attempt 2 failed: The final check/);
  assert.match(first.input, /the disk is full, so the check cannot write \[reported/);
  assert.match(second.input, why);
  assert.ok(built.includes('Cause: wizzed.json:1: The file broken-1') && !built.includes('Free some space'), 'only the proven cause goes on');
});

test('TE2-04 no proven cause in two sessions: the package stops, and nothing is repaired on a guess', async t => {
  const p = await runProject(t, { packages, work, agent: { diagnose: [WRONG['it ran nothing'][0]] } });
  assert.deepEqual([codes(await p.run()), counted(p)], [[4, ['DIAGNOSIS_UNPROVEN', 'LIMITS_USED_UP']], [2, 0, 2]]);
  assert.deepEqual([codes(await p.run()), counted(p)], [[4, ['LIMITS_USED_UP']], [2, 0, 2]]);
});

test('TE2-04 a diagnosis changes nothing that counts', async t => {
  const p = await runProject(t, { packages, work, agent: { diagnose: [{ ...diagnosis(), files: { 'broken-1': null, 'mine.txt': 'x' } }] } }), r = p.ok(await p.run()).data, { cwd, words } = p.agent.seen('diagnose')[0];
  assert.ok(cwd !== p.agent.seen('session')[0].cwd && !p.git('ls-tree', '--name-only', r.commit).includes('mine.txt'));
  assert.ok(words.includes('--session-id'), 'a session of its own');
});
