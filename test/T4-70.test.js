'use strict';
// R4-70: with the owner's word one project goes on above 80 % of the week, up to the fixed limits. It ends at the weekly reset, and no session can give it.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { AGENT, HOUR, at, reading, device, ledgerOf } = require('./budget-ledger.js');
const { fakeAgent, REPORT } = require('./fake-agent.js');
const { fakeIsolation } = require('./fake-isolation.js');
const { startWz } = require('./helpers.js');
const budget = require('../core/budget.js');
const { run } = require('../core/session.js');

const of = project => ({ step: 'build', model: 'm', unattended: true, project }), OWN = { weeklySharePercent: 80, ownerSharePercent: 20, coreFocus: 'one' };
const word = (project, more) => ({ untilConsumed: { project, agent: 'claude', until: at(100), ...more } }), used = { code: 'BUDGET_USED' };
const report = (five, week) => { const r = REPORT(five); r.rate_limits.limits[1].percent = week; return { report: r }; }, RESET = '2099-01-05T00:00:00Z';
const PERSON = ['-r', path.join(__dirname, 'person.js')];

test('T4-70 with the word it goes on at 80 % and stops at 95 %, and the 5-hour window keeps its 90 %', async t => {
  const d = device(t, OWN);
  await assert.rejects(budget.look(AGENT, reading(0, 81), of('one')), used);
  d.settings({ ...OWN, ...word('one') });
  await budget.look(AGENT, reading(0, 93), of('one'));
  await assert.rejects(budget.look(AGENT, reading(0, 93.1), of('one')), /weekly window: 93\.1 % used, 2 % reserved, limit 95 %/);
  await assert.rejects(budget.look(AGENT, reading(80.1, 85), of('one')), /five-hour window.*limit 90 %/);
});

test('T4-70 after the reset 80 % holds again', async t => {
  const d = device(t, { ...OWN, ...word('one') });
  await budget.settle(AGENT, await budget.reserve(AGENT, reading(0, 85), of('one')), reading(1, 86, 1));
  await budget.look(AGENT, reading([1, 106], [70, 268], 101), of('one'));
  await assert.rejects(budget.look(AGENT, reading([1, 106], [81, 268], 101), of('one')), /stay free for you: 81 % used/);
  // The maker names the old reset a little differently: still the same week. A week that has not begun is another one.
  d.settings({ ...OWN, ...word('one', { until: new Date(Date.parse(at(100)) + HOUR / 20).toISOString() }) });
  await budget.look(AGENT, reading(1, 86, 2), of('one'));
  await assert.rejects(budget.look(AGENT, reading(1, [86, null], 2), of('one')), used);
});

test('T4-70 the word is for one project and one agent, also outside the focus', async t => {
  const d = device(t, { ...OWN, ...word('two') });
  await budget.look(AGENT, reading(0, 90), of('two'));
  await assert.rejects(budget.look(AGENT, reading(0, 90), of('one')), used);
  await assert.rejects(budget.look(AGENT, reading(0, 10), of('three')), { code: 'NOT_IN_FOCUS' });
  await assert.rejects(budget.look(AGENT, reading([1, 106], [0, 268], 101), of('two')), { code: 'NOT_IN_FOCUS' }, 'after the reset it does not start by itself any more');
  d.settings({ ...OWN, ...word('two', { agent: 'another' }) });
  await assert.rejects(budget.look(AGENT, reading(0, 10), of('two')), { code: 'NOT_IN_FOCUS' });
  await assert.rejects(budget.look(AGENT, reading(0, 10), of(null)), { code: 'NOT_IN_FOCUS' });
});

test('T4-70 a session that runs goes on at 80 % with the word, and is ended at 95 %; taken back, 80 % holds at once', async t => {
  const { every } = budget.LIMITS; budget.LIMITS.every = 300; t.after(() => { budget.LIMITS.every = every; });
  const given = { ...OWN, coreFocus: 'example-tool', untilConsumed: { project: 'example-tool', agent: 'claude', until: RESET } }, hang = { hang: true, end: null };
  const agent = fakeAgent(t, { usage: [report(10, 79), report(10, 81), report(10, 94), report(10, 95)], session: hang }), d = ledgerOf(agent.home, given); let wall = fakeIsolation(t, agent);
  assert.match((await run(agent.options(wall.alone))).reason, /^the budget is used\. weekly window: 95 % used, limit 95 %$/);
  const second = fakeAgent(t, { usage: report(10, 85), session: hang }); wall = fakeIsolation(t, second); const e = ledgerOf(second.home, given), going = run(second.options(wall.alone));
  while (second.seen('usage').length < 3) await new Promise(r => setTimeout(r, 50));
  e.settings({ ...given, untilConsumed: undefined });
  assert.match((await going).reason, /stay free for you: 85 % used, limit 80 %/);
  assert.equal(d.ledger().holds.length, 0);
});

test('T4-70 the owner gives it at a terminal, with the reset that the maker names; a session is refused', async t => {
  const agent = fakeAgent(t, { usage: report(10, 81) }), d = ledgerOf(agent.home, { ...OWN, coreFocus: undefined }), file = path.join(agent.home, '.wizzed', 'config.json');
  const now = () => JSON.parse(fs.readFileSync(file, 'utf8')).budget, listed = JSON.parse(fs.readFileSync(file, 'utf8')); listed.projects = [{ project: 'one', path: 'x' }]; fs.writeFileSync(file, JSON.stringify(listed));
  const ask = async (words, { env = {}, before = PERSON, says = 'y' } = {}) => { const r = await startWz(['profile', '--budget', ...words, '--json'], { cwd: agent.cwd, home: agent.home, env: { PATH: process.env.PATH, TEST_SAYS: says, ...env }, before }); return { ...JSON.parse(r.stdout), shown: r.stderr }; };
  const refused = r => assert.deepEqual([r.exitCode, r.errors[0].code], [3, 'NO_PERSON']), before = now();
  for (const words of [['--until-consumed', 'one'], ['--focus', 'one'], ['--withdraw', 'until-consumed']]) {
    refused(await ask(words, { env: { WZ_SESSION: 's-1', WZ_AGENT: 'claude' } }));
    refused(await ask(words, { before: [] }));
  }
  assert.deepEqual([now(), agent.seen('usage')], [before, []]);
  assert.equal((await ask(['--until-consumed', 'one'], { says: 'n' })).errors[0].code, 'NOT_AGREED'); assert.deepEqual(now(), before);
  const r = await ask(['--until-consumed', 'one']);
  assert.equal(r.exitCode, 0, JSON.stringify(r.errors)); assert.match(r.shown, /up to 95 % of the week, now 81 %, until 2099-01-05/);
  assert.deepEqual([now().untilConsumed.project, now().untilConsumed.agent, Date.parse(now().untilConsumed.until)], ['one', 'claude', Date.parse(RESET)]);
  assert.equal((await ask([])).data.untilConsumed.project, 'one');
  assert.equal((await ask(['--withdraw', 'until-consumed'])).exitCode, 0); assert.deepEqual(now(), before);
  const open = REPORT(10); open.rate_limits.limits[1].resets_at = null; agent.be({ usage: { report: open } });
  assert.equal((await ask(['--until-consumed', 'one'])).errors[0].code, 'NO_WEEKLY_RESET'); assert.deepEqual(now(), before);
  assert.ok(d);
});

test('T4-70 no session may write the settings in which the word stands, and wz doctor shows it beside the limits', async t => {
  const agent = fakeAgent(t); ledgerOf(agent.home, { ...OWN, untilConsumed: { project: 'one', agent: 'claude', until: RESET } });
  await run(agent.options());
  assert.ok(agent.seen('session')[0].settings.permissions.deny.some(rule => rule.includes('.wizzed/config.json')));
  const { stdout } = await startWz(['doctor', '--agents'], { cwd: agent.cwd, home: agent.home, env: { PATH: process.env.PATH } });
  assert.match(stdout, /core focus: one\n.*"one" may go on until the limit of "claude" is consumed, up to 95 % of the week, until 2099-01-05/);
});
