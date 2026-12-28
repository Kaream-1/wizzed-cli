'use strict';
// R4-10: every stop condition of Spec 02, section 4.2, stops the run and is recorded. Used-up limits stand in TE2-02 and TE2-03, a stop request in
// T4-11, a session that takes too long in T4-12, and what stops the whole project in T4-10-project.
const { test } = require('node:test'), assert = require('assert');
const { runProject } = require('./run-project.js');
const { codes, counted } = require('./failures.js');
const { EXIT, WzError } = require('../core/envelope.js');
const shared = require('../core/shared-claim.js');
const journal = require('../core/journal.js');
const adapters = require('../core/adapters.js'), translators = require('../adapters/index.js');

// The entries that say why a run ended, also of runs that never held the package.
const stops = async p => (await journal.readAll('example-tool')).flatMap(j => j.entries).filter(e => e.action === 'stop').map(e => [e.package, e.key]);

test('T4-10 this package: a path outside, a new dependency, a deviation, an unknown fact and a check that cannot run', async t => {
  const names = ['p-1', 'p-2', 'p-3', 'p-4', 'p-5'], p = await runProject(t, {
    packages: { 'p-1': {}, 'p-2': { touches: ['p-2/**'] }, 'p-3': {}, 'p-4': {}, 'p-5': { acceptance: [{ id: 'a1', statement: 'works', proof: 'check:gone' }] } },
    change: q => { q.facts.payments = 'unknown'; q.factPaths = { ...q.factPaths, payments: ['p-4/pay/**'] }; q.checks.push({ ...q.checks[0], id: 'gone', run: ['no-such-program-of-wz'], when: ['p-5/**'] }); } });
  const force = async (name, does, exitCode, code) => { p.does(does); assert.deepEqual(codes(await p.run(name)), [exitCode, [code]], name); };
  await force('p-1', { files: { 'other.txt': 'x' } }, 1, 'OUTSIDE_PACKAGE');
  await force('p-2', { files: { 'p-2/package.json': '{ "dependencies": { "x": "1.0.0" } }\n' } }, 3, 'NEW_DEPENDENCY');
  await force('p-3', { own: true, message: 'Work\n\nDeviation: it needs another goal' }, 3, 'PLAN_FAULT');
  await force('p-4', { files: { 'p-4/pay/a.txt': 'x' } }, 3, 'UNKNOWN_FACT');
  await force('p-5', { own: true }, 4, 'NOT_READY');
  assert.deepEqual([counted(p), names.map(n => p.claimed(n))], [[5, 0, 0], names.map(() => false)], 'one session each, and every package is free again');
  assert.deepEqual(await stops(p), [['p-1', 'OUTSIDE_PACKAGE'], ['p-2', 'NEW_DEPENDENCY'], ['p-3', 'PLAN_FAULT'], ['p-4', 'UNKNOWN_FACT'], ['p-5', 'NOT_READY']]);
});

test('T4-10 this package: a deviation of a session that did not finish, or whose context was full, stops it before another one goes on', async t => {
  const message = 'Work\n\nDeviation: it needs another goal', FULL = { type: 'assistant', message: { content: [], usage: { input_tokens: 900_000 } } };
  const p = await runProject(t, { packages: { 'p-1': {}, 'p-2': {} }, work: [{ own: true, message, crash: true }] });
  assert.deepEqual([codes(await p.run()), counted(p)], [[3, ['PLAN_FAULT']], [1, 0, 0]]);
  p.does({ own: true, message, say: [FULL], stay: true });
  assert.deepEqual([codes(await p.run('p-2')), counted(p)], [[3, ['PLAN_FAULT']], [2, 0, 0]]);
});

test('T4-10 this package: what the session left is looked at also if wz was ended by force right after it', async t => {
  const p = await runProject(t, { packages: { 'p-1': { touches: ['p-1/**'] }, 'p-2': {} } });
  for (const [name, does, code] of [['p-1', { files: { 'p-1/package.json': '{ "dependencies": { "x": "1.0.0" } }\n' } }, 'NEW_DEPENDENCY'], ['p-2', { own: true, message: 'Work\n\nDeviation: it needs another goal' }, 'PLAN_FAULT']]) {
    p.does(does);
    await p.runApart({ TEST_END_AT: '7' }, name);
    assert.equal((await p.entries(name)).at(-1).action, 'session-start');
    const r = await p.run(name);
    assert.deepEqual([codes(r), r.data.push, r.data.session], [[3, [code]], null, null], name);
  }
});

test('T4-10 this package: a claim that is lost', async t => {
  const { guard } = shared; t.after(() => { shared.guard = guard; });
  const p = await runProject(t);
  shared.guard = async () => { throw new WzError(EXIT.refused, 'CLAIM_LOST', 'p-1 was taken over'); };
  assert.deepEqual([codes(await p.run()), p.remoteBranches(), await stops(p)], [[3, ['CLAIM_LOST']], [], [['p-1', 'CLAIM_LOST']]]);
});

test('T4-10 everything: a usage that cannot be read, and a missing permission floor', async t => {
  const p = await runProject(t, { agent: { usage: { text: '', exit: 1 } } });
  assert.deepEqual([codes(await p.run()), counted(p)], [[4, ['USAGE_UNREADABLE']], [0, 0, 0]]);
  p.be({});
  const [{ id, manifest }] = adapters.list(), one = translators[id];
  t.after(() => { translators[id] = one; });
  translators[id] = { ...one, manifest: { ...manifest, permissionFloor: [] } };
  assert.deepEqual([codes(await p.run()), counted(p)], [[4, ['PERMISSION_FLOOR_MISSING']], [0, 0, 0]]);
  assert.deepEqual(await stops(p), [['p-1', 'USAGE_UNREADABLE'], ['p-1', 'PERMISSION_FLOOR_MISSING']]);
});
