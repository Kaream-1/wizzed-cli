'use strict';
// R4-64: without the success of every command no session starts, and nothing is installed that the rules of the project do not allow.
const { test } = require('node:test'), assert = require('assert');
const { node, INSTALL, project, is } = require('./ready-project.js');

test('T4-64 a command that fails, one that hangs and one whose need is absent: no session, and the end of the output is shown', async t => {
  const p = await project(t, [node('console.log("first line"); console.error("no such part"); process.exit(7)')], { work: [{ own: true }], change: x => { x.needs = { gone: { probe: ['no-such-program-here'], match: '.' } }; } });
  is(await p.run(), 4, 'PREPARE_FAILED', /ended with 7/);
  assert.ok(p.asked.some(text => /no such part/.test(text)));
  assert.ok(!JSON.stringify(await p.entries()).includes('no such part"'), 'the output stands only in its log');
  p.target([node('setInterval(() => {}, 1000)', { timeoutSeconds: 1 })]);
  is(await p.run(), 4, 'PREPARE_FAILED', /not finished after 1 seconds/);
  p.target([node('', { needs: ['gone'] })]);
  is(await p.run(), 4, 'PREPARE_FAILED', /gone: /);
  assert.deepEqual([p.agent.seen('session').length, p.claimed()], [0, false]);
  p.target([node(INSTALL)]);
  assert.equal(p.ok(await p.run()).data.state, 'finished', 'the same package goes on as soon as the command works');
});

test('T4-64 parts that the rules of the project do not allow are not installed', async t => {
  const rules = { schemaVersion: 1, waitDays: 3, managers: [], scriptsAllowed: [], licencesAllowed: ['MIT'], exceptions: [] };
  const p = await project(t, [node(INSTALL)], { files: { '.wizzed/intake.json': JSON.stringify(rules) }, packages: { 'p-1': { touches: ['p-1/**', 'vendor/**'] } }, work: [{ files: { 'vendor/thing/a.js': 'x' }, message: 'Work\n\nDeviation: stop here' }] });
  const first = await p.run();
  is(first, 3, 'PLAN_FAULT');
  p.git('worktree', 'remove', '--force', first.data.worktree);
  is(await p.run(), 4, 'PREPARE_FAILED', /Nothing was installed[\s\S]*vendor\/thing/);
  assert.deepEqual([p.agent.seen('session').length, (await p.did('prepare')).filter(e => e.exitCode === 0).length], [1, 1]);
});
