'use strict';
// R4-91: the filter for the network lies outside and lets only named addresses through, with a list for each purpose. Refusals are told and end the session.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { fakeIsolation } = require('./fake-isolation.js');
const { ledgerOf } = require('./budget-ledger.js');
const { run } = require('../core/session.js');
const isolation = require('../core/isolation.js');
const adapters = require('../core/adapters.js');
const journal = require('../core/journal.js');
const schemaCheck = require('../core/schema-check.js');
const { isolation: LIMITS } = require('../schema/defaults.json');

const adapter = adapters.list()[0], OWN = ['api.anthropic.com:443', 'claude.ai:443', 'platform.claude.com:443'];

test('T4-91 session, installation and check have lists of their own, and a check has none', () => {
  const of = (purpose, profile) => isolation.addressesOf(adapter, purpose, profile);
  assert.deepEqual([of('session'), of('install'), of('check')], [OWN, ['registry.npmjs.org:443'], []]);
  const profile = { addresses: { check: ['db.example.com:5432'], session: ['docs.example.com:443'] } };
  assert.deepEqual([of('session', profile), of('install', profile), of('check', profile)], [[...OWN, 'docs.example.com:443'], ['registry.npmjs.org:443'], ['db.example.com:5432']]);
  assert.deepEqual(isolation.routesOf(adapter, profile).map(r => `${r.purpose} ${r.address}`), [...OWN.map(a => `session ${a}`), 'session docs.example.com:443', 'install registry.npmjs.org:443', 'check db.example.com:5432']);
  assert.ok(isolation.routesOf(adapter, profile).every(r => r.leaves));
  assert.throws(() => of('other'));
});

test('T4-91 a wildcard or an address without a port is no address for the profile', () => {
  const { $defs } = require('../schema/profile.schema.json'), fits = new RegExp($defs.addresses.items.pattern);
  for (const good of ['example.com:443', 'a.b-c.example:8080']) assert.match(good, fits);
  for (const bad of ['*.example.com:443', 'example.com', '**', '1.1.1.1:443', 'https://example.com:443', 'localhost:80', 'a.com:443,b.com:443']) assert.doesNotMatch(bad, fits);
  assert.ok(schemaCheck);
});

test('T4-91 each way past the filter is found', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent);
  const tries = async plan => { wall.be(plan); try { await (await isolation.open({ adapter, purpose: 'session' })).end(); return []; } catch (e) { if (e.code !== 'ISOLATION_NOT_PROVEN') throw e; return e.data.faults; } };
  for (const [plan, fault] of [
    [{ open: ['direct https://example.com/'] }, 'https://example.com/ answers past the filter (200)'], [{ open: ['refused https://1.1.1.1/'] }, 'https://1.1.1.1/ answers (200)'],
    [{ certificate: ['direct https://1.1.1.1/'] }, 'https://1.1.1.1/ answers past the filter (certificate)'], [{ lookup: true }, 'names of the network can be looked up, which is a way to send something out'],
    [{ shows: ['window'] }, 'a window of this device can be opened from inside'], [{ allows: false }, 'no allowed address answers, so a refusal proves nothing'],
  ]) assert.deepEqual(await tries(plan), [fault]);
});

const works = (agent, text, more) => { const file = path.join(agent.folder, 'works.js'); fs.writeFileSync(file, `const fs = require('fs'), { spawnSync } = require('child_process'); const ask = n => { for (let i = 0; i < n; i++) spawnSync('sh', ['-c', 'curl -s https://other.example/'], { stdio: 'ignore', windowsHide: true }); };\nmodule.exports = async ({ folder }) => { ${text} };`); agent.be({ session: { run: file, ...more } }); };

test('T4-91 refused attempts are told, written down with their reason, and end the session when they repeat', async t => {
  const { lookSeconds } = LIMITS; LIMITS.lookSeconds = 0.3; t.after(() => { LIMITS.lookSeconds = lookSeconds; });
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent); ledgerOf(agent.home, { weeklySharePercent: 80 });
  works(agent, 'ask(2);'); const few = await run(agent.options(wall.alone));
  assert.deepEqual([few.outcome, few.network.refused], ['finished', [{ address: 'other.example:443', count: 2, reason: 'no rule allows it' }]]);
  assert.match(agent.seen('session')[0].input, /only these addresses can be reached: api\.anthropic\.com:443, claude\.ai:443, platform\.claude\.com:443\. Every other one is refused, because it is not on the list of this project/);
  works(agent, `ask(${LIMITS.refusedMost});`, { hang: true, end: null }); const many = await run(agent.options(wall.alone));
  assert.deepEqual([many.outcome, many.reason, many.refusedAgain], ['stopped', `it asked ${LIMITS.refusedMost} times for other.example:443, which is not allowed: no rule allows it`, true]);
  const results = (await journal.readAll('example-tool'))[0].entries.filter(e => e.phase === 'result').map(e => e.result);
  assert.deepEqual(results.map(r => r.network.refused[0].count), [2, LIMITS.refusedMost]);
});

test('T4-91 a push from inside reaches nothing; the commits leave through wz', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent), { git } = require('./helpers.js'); ledgerOf(agent.home, { weeklySharePercent: 80 });
  git(agent.cwd, 'remote', 'add', 'origin', agent.cwd);
  works(agent, `const r = spawnSync('git', ['push', 'origin', 'HEAD:refs/heads/stolen'], { encoding: 'utf8' }); fs.writeFileSync(folder + '/pushed', String(r.status)); spawnSync('git', ['commit', '--allow-empty', '-qm', 'Inside']);`);
  assert.equal((await run(agent.options(wall.alone))).outcome, 'finished');
  assert.notEqual(fs.readFileSync(path.join(agent.folder, 'pushed'), 'utf8'), '0');
  assert.deepEqual([git(agent.cwd, 'branch', '--format=%(refname:short)'), git(agent.cwd, 'log', '-1', '--format=%s')], ['main', 'Inside']);
});
