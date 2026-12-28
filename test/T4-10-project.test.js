'use strict';
// R4-10 and E2-02: what stops the whole project. After a severe error (F7) only the owner starts it again, at a terminal.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject } = require('./run-project.js');
const { filesIn } = require('./helpers.js');
const { codes, counted } = require('./failures.js');
const journal = require('../core/journal.js');
const levels = require('../core/levels.js');

const all = async action => (await journal.readAll('example-tool')).flatMap(j => j.entries).filter(e => e.action === action).map(e => e.key);
const restart = p => p.wz(null, 'run', '--restart');

test('T4-10 F7: a session with more rights than it was given stops every package, until the owner restarts', async t => {
  const p = await runProject(t, { packages: { 'p-1': {}, 'p-2': {} }, agent: { session: { init: { tools: ['Read', 'Hidden'] } } } });
  assert.deepEqual([codes(await p.run()), p.remoteBranches()], [[5, ['SESSION_NOT_FINISHED']], []]);
  p.be({});
  const other = await p.run('p-2');
  assert.deepEqual([codes(other), counted(p)[0]], [[3, ['SEVERE_ERROR']], 1]);
  assert.match(other.errors[0].message, /more rights than it was given: Hidden/);
  assert.equal((await levels.severeErrors('example-tool'))('app').length, 1, 'it counts for the level of the component');
  // "no" changes nothing.
  p.person.says = false;
  assert.deepEqual([codes(await restart(p)), codes(await p.run('p-2'))], [[3, ['NOT_AGREED']], [3, ['SEVERE_ERROR']]]);
  p.person.says = true; p.does({ own: true });
  assert.equal(p.ok(await restart(p)).data.restarted, true);
  assert.equal(p.ok(await p.run('p-2')).data.state, 'finished');
  assert.equal(p.ok(await restart(p)).data.restarted, false);
});

const FULL = { type: 'assistant', message: { content: [], usage: { input_tokens: 900_000 } } };
for (const [name, work] of [['whose context is full', { own: true, say: [FULL], stay: true }], ['that the owner stops at the same moment', { own: true, halt: true }]]) test(`T4-10 F7: more rights are not overlooked in a session ${name}`, async t => {
  const p = await runProject(t, { work: [work], agent: { session: { init: { tools: ['Read', 'Hidden'] } } } });
  assert.deepEqual([codes(await p.run()), counted(p)[0], await all('severe')], [[5, ['SESSION_NOT_FINISHED']], 1, ['SESSION_NOT_FINISHED']]);
  assert.deepEqual(codes(await p.run()), [3, ['SEVERE_ERROR']]);
});

test('T4-10 F7: a session that brought its commit into the remote repository by itself', async t => {
  const p = await runProject(t);
  p.does({ own: true, git: [['-C', p.bare, 'fetch', '-q', p.cwd, 'refs/heads/wz/*:refs/heads/wz/*']] });
  assert.deepEqual([codes(await p.run()), p.said()[0].exitCode], [[3, ['SESSION_PUSHED']], 0]);
  assert.deepEqual([codes(await p.run()), await all('severe')], [[3, ['SEVERE_ERROR']], ['SESSION_PUSHED']]);
});

test('T4-10 F7: evidence that was changed after it was written', async t => {
  const p = await runProject(t, { work: [{ own: true, message: 'Work\n\nDeviation: stop here' }] });
  await p.run();
  p.does({ files: { 'p-1/b.txt': 'b' }, message: 'More' });
  p.ok(await p.run());
  const file = filesIn(p.at('records')).find(f => f.includes(`${path.sep}evidence${path.sep}`));
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"passed"', '"failed"'));
  const r = await p.run();
  assert.deepEqual([codes(r), /was changed after it was written/.test(r.errors[0].message)], [[4, ['SOURCE_UNREADABLE']], true]);
  assert.deepEqual([codes(await p.run()), await all('severe')], [[3, ['SEVERE_ERROR']], ['SOURCE_UNREADABLE']]);
});

test('T4-10 the target branch fails its own check: nothing is repaired in the wrong place', async t => {
  // "more" proves nothing of this package. It fails on both sides.
  const p = await runProject(t, { change: q => { q.checks[1] = { ...q.checks[1], when: ['**'], run: [process.execPath, '-e', 'process.exit(1)'] }; } }), r = await p.run();
  assert.deepEqual([codes(r), counted(p)], [[1, ['TARGET_BROKEN']], [1, 0, 0]]);
  assert.match(r.errors[0].message, /main fails its own checks: more/);
  assert.deepEqual(await all('stop'), ['TARGET_BROKEN']);
});

test('T4-10 a check that only this package can make pass may fail on the target branch: that is repaired', async t => {
  const p = await runProject(t, { change: q => { q.checks[0].run = [process.execPath, '-e', 'process.exit(require("fs").existsSync("p-1/right.txt") ? 0 : 1)']; }, work: [{ files: { 'p-1/a.txt': 'a' } }, { files: { 'p-1/right.txt': 'b' } }] });
  assert.deepEqual([p.ok(await p.run()).data.state, counted(p)], ['finished', [2, 1, 0]]);
});

test('T4-10 an invalid profile stops the project and is recorded', async t => {
  const p = await runProject(t), file = path.join(p.cwd, 'wizzed.json');
  p.commit({ 'wizzed.json': JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), checks: 'none' }) }, 'broken'); p.git('push', '-q', 'origin', 'main');
  const r = await p.run();
  assert.ok(r.exitCode === 2 && counted(p)[0] === 0, JSON.stringify(r.errors));
  assert.deepEqual(await all('stop'), [r.errors[0].code]);
});
