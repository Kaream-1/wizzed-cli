'use strict';
// R4-69: only the sessions of the one project that the owner named as core focus start by themselves, up to their share of the week.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { AGENT, reading, device, ledgerOf } = require('./budget-ledger.js');
const { fakeAgent, REPORT } = require('./fake-agent.js');
const { fakeIsolation } = require('./fake-isolation.js');
const { makeProject } = require('./sample-project.js');
const { tempFolder, wz, startWz } = require('./helpers.js');
const budget = require('../core/budget.js');
const { run } = require('../core/session.js');

const of = project => ({ step: 'build', model: 'm', unattended: true, project }), OWN = { weeklySharePercent: 80, ownerSharePercent: 20 };
const outside = words => ({ exitCode: 3, code: 'NOT_IN_FOCUS', message: words });
const PERSON = ['-r', path.join(__dirname, 'person.js')];

test('T4-69 two projects with work ready, one named: only that one starts, and it stops at 80 %. Name the other: it changes. Name none: nothing starts', async t => {
  const d = device(t, { ...OWN, coreFocus: 'one' });
  await budget.look(AGENT, reading(0, 78), of('one'));
  await assert.rejects(budget.look(AGENT, reading(0, 78.1), of('one')), { code: 'BUDGET_USED' });
  await assert.rejects(budget.reserve(AGENT, reading(0, 0), of('two')), outside(/"two" do not start by themselves: the core focus is "one"/));
  assert.equal(fs.existsSync(d.file), false, 'nothing was reserved');
  d.settings({ ...OWN, coreFocus: 'two' });
  await budget.look(AGENT, reading(0, 0), of('two'));
  await assert.rejects(budget.look(AGENT, reading(0, 0), of('one')), outside(/the core focus is "two"/));
  d.settings({ ...OWN, coreFocus: undefined });
  for (const name of ['one', 'two', null]) await assert.rejects(budget.look(AGENT, reading(0, 0), of(name)), outside(/has named no core focus/));
});

test('T4-69 a session that the owner starts needs no focus', async t => {
  device(t, { ...OWN, coreFocus: 'one' });
  await budget.look(AGENT, reading(0, 90), { ...of('two'), unattended: false });
});

test('T4-69 the session itself asks for its project, and starts nothing outside the focus', async t => {
  const agent = fakeAgent(t), d = ledgerOf(agent.home, { ...OWN, coreFocus: 'other' }), wall = fakeIsolation(t, agent), alone = agent.options(wall.alone);
  await assert.rejects(run(alone), outside(/"example-tool"/));
  assert.deepEqual([agent.seen('session'), d.ledger === undefined], [[], false]);
  d.settings({ ...OWN, coreFocus: 'example-tool' });
  assert.equal((await run(alone)).outcome, 'finished');
});

test('T4-69 a session that runs is not ended because the owner names another project', async t => {
  const { every } = budget.LIMITS; budget.LIMITS.every = 300; t.after(() => { budget.LIMITS.every = every; });
  const report = week => { const r = REPORT(10); r.rate_limits.limits[1].percent = week; return { report: r }; };
  const agent = fakeAgent(t, { usage: report(20), session: { hang: true, end: null } }), d = ledgerOf(agent.home, OWN), wall = fakeIsolation(t, agent), going = run(agent.options(wall.alone));
  while (agent.seen('usage').length < 2) await new Promise(r => setTimeout(r, 50));
  d.settings({ ...OWN, coreFocus: 'other' });
  const read = agent.seen('usage').length;
  while (agent.seen('usage').length < read + 3) await new Promise(r => setTimeout(r, 50));
  agent.be({ usage: report(80), session: { hang: true, end: null } });
  assert.match((await going).reason, /stay free for you: 80 % used, limit 80 %/);
});

test('T4-69 the owner names it at a terminal; everything else in the settings stays; a name that nobody knows is refused', async t => {
  const home = tempFolder(t), cwd = tempFolder(t), file = path.join(home, '.wizzed', 'config.json'); makeProject(cwd);
  const more = { schemaVersion: 1, device: 'here', projects: [{ project: 'other', path: 'x' }], agents: { order: ['claude'] } }, write = own => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ ...more, ...(own && { budget: own }) })); };
  const now = () => JSON.parse(fs.readFileSync(file, 'utf8')), ask = async (words, says = 'y', before = PERSON) => { const r = await startWz(['profile', '--budget', ...words, '--json'], { cwd, home, env: { TEST_SAYS: says }, before }); return { ...JSON.parse(r.stdout), shown: r.stderr }; };
  const code = r => [r.exitCode, r.errors[0]?.code];
  write(null); assert.deepEqual(code(await ask(['--focus', 'other'])), [3, 'NO_BUDGET']);
  const none = await ask([]); assert.deepEqual([none.exitCode, none.data.coreFocus], [0, null]);
  write(OWN);
  assert.deepEqual(code(await ask(['--focus', 'othr'])), [2, 'UNKNOWN_PROJECT']);
  assert.deepEqual(code(await ask(['--focus', 'other'], 'n')), [3, 'NOT_AGREED']);
  assert.deepEqual(now(), { ...more, budget: OWN });
  const first = await ask(['--focus', 'other']); assert.equal(first.exitCode, 0, JSON.stringify(first.errors)); assert.match(first.shown, /Only sessions of "other" start by themselves/);
  assert.deepEqual(now(), { ...more, budget: { ...OWN, coreFocus: 'other' } });
  const { project } = JSON.parse(fs.readFileSync(path.join(cwd, 'wizzed.json'), 'utf8'));
  assert.match((await ask(['--focus', project])).shown, /no longer those of "other"/);
  assert.equal(now().budget.coreFocus, project, 'the project of this folder needs no entry');
  const seen = wz(['profile', '--budget'], { cwd, home }); assert.equal(seen.exitCode, 0); assert.ok(seen.stdout.includes(`core focus: ${project}`));
  assert.equal((await ask(['--withdraw', 'focus'])).exitCode, 0); assert.deepEqual(now().budget, OWN);
  for (const words of [['--focus', 'other', '--withdraw', 'focus'], ['--withdraw', 'all'], ['--check']]) assert.deepEqual(code(await ask(words)), [2, 'WRONG_USE'], words.join(' '));
});
