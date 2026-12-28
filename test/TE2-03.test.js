'use strict';
// E2-03: the same failure twice moves on to a diagnosis. It is not repaired a third time, also not by another run.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject } = require('./run-project.js');
const { diagnosis, codes, counted, failures } = require('./failures.js');

const packages = { 'p-1': { touches: ['**'] } }, broken = n => ({ files: { 'broken-1': 'x', 'p-1/a.txt': `${n}\n` } });

test('TE2-03 an error that repair cannot solve: one repair, one diagnosis, one build with the new approach, then the package stops', async t => {
  const p = await runProject(t, { packages, work: [1, 2, 3, 4].map(broken), agent: { diagnose: [diagnosis()] } }), r = await p.run();
  assert.deepEqual([codes(r), counted(p), await failures(p)], [[1, ['NOT_READY', 'LIMITS_USED_UP']], [3, 0, 1], ['F3 repair', 'F3 diagnose', 'F4 diagnosis', 'F3 stop']]);
  const last = p.agent.seen('session')[2].input;
  for (const part of ['Cause: wizzed.json:1: The file broken-1 lies in the project', 'New approach: Remove broken-1', '[reported; diagnose session']) assert.ok(last.includes(part), part);
  assert.deepEqual([codes(await p.run()), counted(p)], [[4, ['LIMITS_USED_UP']], [3, 0, 1]], 'nothing starts again by itself');
});

test('TE2-03 a diagnosis helps: the build after it finishes the package', async t => {
  const p = await runProject(t, { packages, work: [broken(1), broken(2), { files: { 'broken-1': null } }], agent: { diagnose: [diagnosis()] } });
  assert.deepEqual([p.ok(await p.run()).data.state, counted(p)], ['finished', [3, 1, 1]]);
});

test('TE2-03 a run that is stopped before the diagnosis is there: the next one diagnoses first and does not repair', async t => {
  const p = await runProject(t, { packages, work: [broken(1), broken(2), { files: { 'broken-1': null } }], agent: { diagnose: [{ halt: true }, diagnosis()] } });
  assert.deepEqual([codes(await p.run()), counted(p)], [[3, ['STOPPED']], [2, 0, 1]]);
  assert.match((await p.run('p-1', '--dry')).text, /Next: +a diagnose session, then a session/);
  assert.deepEqual([p.ok(await p.run()).data.state, counted(p)], ['finished', [3, 1, 2]]);
  assert.deepEqual(fs.readdirSync(p.at('worktrees')).filter(n => n !== 'runs' && fs.existsSync(path.join(p.at('worktrees'), n, '.git'))), [], 'no copy was left behind');
});

test('TE2-03 wz is ended by force when the diagnosis began: the next run diagnoses, and does not check or repair the same failure again', async t => {
  const names = ['p-1', 'p-2'], work = [broken(1), broken(2), { files: { 'broken-1': null } }];
  const p = await runProject(t, { packages: Object.fromEntries(names.map(n => [n, { touches: ['**'] }])), work: [...work, ...work], agent: { diagnose: [diagnosis()] } });
  p.ok(await p.run());
  const at = (await p.entries()).findIndex(e => e.action === 'session-start' && e.result?.step === 'diagnose') + 1;
  await p.runApart({ TEST_END_AT: String(at) }, 'p-2');
  assert.deepEqual([(await p.entries('p-2')).at(-1).result, await failures(p, 'p-2'), counted(p)], [{ step: 'diagnose' }, ['F3 repair', 'F3 diagnose'], [5, 1, 1]]);
  assert.equal(p.ok(await p.run('p-2')).data.state, 'finished');
  assert.deepEqual([await failures(p, 'p-2'), counted(p)], [['F3 repair', 'F3 diagnose', 'F4 diagnosis'], [6, 2, 2]]);
});
