'use strict';
// R4-24: without a proven isolation nothing starts by itself. wz doctor shows the state.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { fakeIsolation } = require('./fake-isolation.js');
const { ledgerOf } = require('./budget-ledger.js');
const { run } = require('../core/session.js');
const { isolationState, tryIsolation } = require('../core/doctor.js');
const isolation = require('../core/isolation.js');
const adapters = require('../core/adapters.js');

test('T4-24 switched off, or with one way out, an unattended start ends with exit 3 and starts nothing', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent, { ready: false, reason: 'its service does not run' }); ledgerOf(agent.home, { weeklySharePercent: 80 });
  await assert.rejects(run(agent.options(wall.alone)), { exitCode: 3, code: 'ISOLATION_MISSING', message: 'The isolation is not ready: its service does not run' });
  assert.deepEqual(wall.made, []);
  wall.be({ open: ['refused https://example.com/'] });
  await assert.rejects(run(agent.options(wall.alone)), { exitCode: 3, code: 'ISOLATION_NOT_PROVEN', message: 'The isolation does not hold: https://example.com/ answers (200)' });
  assert.deepEqual(wall.ended, wall.made.map(m => m.name), 'it is removed');
  await assert.rejects(run(agent.options({ found: wall.found, isolated: true })), { code: 'ISOLATION_NOT_PROVEN' });
  const { isolation: own, ...without } = adapters.list()[0].manifest;
  await assert.rejects(isolation.open({ adapter: { id: 'claude', manifest: without }, purpose: 'session' }), { exitCode: 3, code: 'ISOLATION_MISSING' });
  assert.deepEqual([agent.seen(), fs.existsSync(path.join(agent.home, '.wizzed', 'state', 'budget', 'claude.json')), Boolean(own)], [[], false, true], 'not even its usage was asked for');
  await t.test('work that a person watches goes on', async () => assert.equal((await run(agent.options())).outcome, 'finished'));
  await t.test('no marker stays behind', () => assert.deepEqual(fs.readdirSync(agent.home).filter(f => f.startsWith('wz-marker')), []));
});

test('T4-24 wz doctor shows the state of each agent, and what an allowed address leaves open', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent, { ready: false }), look = async () => (await isolationState(agent.home, ['claude'])).lines[0];
  assert.equal(await look(), 'not ready   isolation of claude, the stand-in: its service does not run, so nothing of it starts by itself on this device');
  wall.be({}); assert.match(await look(), /^not proven {2}isolation of claude, the stand-in: it was never tried on this device/);
  wall.be({ lookup: true }); const bad = await tryIsolation({ cwd: agent.home });
  assert.deepEqual([bad.exitCode, bad.data.isolation.map(r => r.ok)], [3, [false, false, false]]); assert.match(bad.text, /names of the network can be looked up/);
  assert.match(await look(), /^not proven .*names of the network can be looked up/);
  wall.be({}); const good = await tryIsolation({ cwd: agent.home });
  assert.deepEqual([good.exitCode, good.data.isolation.map(r => [r.purpose, r.ok])], [0, [['session', true], ['install', true], ['check', true]]]);
  const { lines, errors, data } = await isolationState(agent.home, ['claude']);
  assert.match(lines[0], /^proven {6}isolation of claude, the stand-in, tried 2/); assert.match(lines[1], /^ {2}api\.anthropic\.com:443 \(session\) leaves open: what a session sends to its model/);
  assert.deepEqual([errors, data.agents[0].state, data.agents[0].routes.length, data.workplace], [[], 'proven', 4, null]);
  wall.be({ version: '2.0' }); assert.match(await look(), /^not proven .*it was proven with 1\.0, and now there is 2\.0/);
  wall.be({ end: 'busy' }); assert.deepEqual((await tryIsolation({ cwd: agent.home })).warnings.map(w => w.code), ['ISOLATION_LEFT', 'ISOLATION_LEFT', 'ISOLATION_LEFT']);
});
