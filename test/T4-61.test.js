'use strict';
// R4-61: one register of agents, filled by the adapters. What an agent does not tell is "unknown", and without a passed trial it gets no session.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { root, filesIn } = require('./helpers.js');
const { doctorCommand, registerOf } = require('../core/doctor.js');
const { reviewer } = require('../core/review.js');
const { run } = require('../core/session.js');
const adapters = require('../core/adapters.js');
const names = require('./word-list.json').agents;

const [real] = adapters.list(), tested = { version: real.manifest.agentVersions.maxTested };
const changed = more => ({ ...real, manifest: { ...real.manifest, ...more } });
const ask = async (agent, plan, adapter = real) => { agent.be({ ...tested, ...plan }); const r = await registerOf({ cwd: agent.cwd }, [adapter]); return { ...r, row: r.data.agents[0], codes: r.warnings.map(w => w.code) }; };

test('T4-61 the register says for an agent all that R4-61 names, and asks for it anew each time', async t => {
  const agent = fakeAgent(t, tested), { data: { agents: [row] }, warnings, text } = await doctorCommand.run({ cwd: agent.cwd, options: { agents: true } });
  assert.deepEqual(Object.keys(row), ['agent', 'installed', 'version', 'versionState', 'signedIn', 'signInEnds', 'trial', 'abilities', 'models', 'limits', 'reasons', 'readAt']);
  assert.deepEqual([row.agent, row.installed, row.version, row.versionState, row.signedIn, row.signInEnds, row.trial, row.reasons], [real.id, true, tested.version, 'tested', true, '2099-01-22T23:56:01.218Z', real.manifest.trial, {}]);
  assert.deepEqual(row.models, [...new Set(Object.values(real.manifest.models))]); assert.deepEqual(row.limits.windows.slice(0, 2).map(w => [w.windowKey, w.usedPercent]), [['five-hour', 10], ['weekly', 7]]);
  assert.equal(row.abilities.readOnly, 'supported'); assert.deepEqual(warnings, []); assert.match(text, /signed in: yes, until 2099-01-22/); assert.match(text, /five-hour 10 %/);
  assert.equal((await ask(agent, { usage: 55 })).row.limits.windows[0].usedPercent, 55, 'nothing is kept');
  assert.deepEqual(agent.seen('session'), [], 'no session is started for it');
});

test('T4-61 an ability removed, signed out, an unknown version, limits that cannot be read: each is said', async t => {
  const agent = fakeAgent(t), { hooks, ...rest } = real.manifest.capabilities;
  const gone = await ask(agent, {}, changed({ capabilities: rest })); assert.equal(gone.row.abilities.hooks, 'unknown', 'what is not told is not "no"'); assert.match(gone.text, /not or not wholly: .*hooks unknown/);
  assert.match((await ask(agent, {}, changed({ capabilities: { ...rest, hooks: { status: 'unavailable' } } }))).text, /hooks unavailable/);
  const out = await ask(agent, { signIn: { loggedIn: false, loginExpiresAt: null }, signInExit: 1 }); assert.deepEqual([out.row.signedIn, out.row.signInEnds, out.row.limits, out.codes], [false, 'unknown', 'unknown', ['AGENT_SIGNED_OUT']]); assert.match(out.text, /signed in: no\n/);
  assert.equal(agent.seen('usage').length, 2, 'without a sign-in nobody asks for limits');
  const version = await ask(agent, { version: 'none' }); assert.deepEqual([version.row.installed, version.row.version, version.row.versionState, version.codes], [true, 'unknown', 'unknown', ['AGENT_UNKNOWN']]);
  for (const usage of [{ text: '', exit: 1 }, { text: 'nothing' }]) { const limits = await ask(agent, { usage }); assert.deepEqual([limits.row.limits, limits.codes], ['unknown', ['AGENT_LIMITS_UNKNOWN']]); assert.ok(limits.row.reasons.limits); assert.match(limits.text, /limits: unknown/); }
  for (const signIn of [{ text: '' }, { text: 'Hello' }, { text: 'null' }, { loggedIn: 'yes' }]) { const s = await ask(agent, { signIn }); assert.deepEqual([s.row.signedIn, s.codes], ['unknown', ['AGENT_SIGN_IN_UNKNOWN']], JSON.stringify(signIn)); }
  const silent = await ask(agent, {}, { ...real, signIn: undefined }); assert.deepEqual([silent.row.signedIn, silent.codes], ['unknown', ['AGENT_SIGN_IN_UNKNOWN']]);
  const absent = await ask(agent, {}, changed({ program: ['no-such-program-of-wz'] })); assert.deepEqual([absent.row.installed, absent.row.version, absent.row.signedIn, absent.row.limits, absent.codes], [false, 'unknown', 'unknown', 'unknown', []]);
});

test('T4-61 the name of an account appears nowhere, also not when an answer is broken', async t => {
  const agent = fakeAgent(t), planted = /planted/i, report = { rate_limits: { limits: [{ kind: 'session', percent: 'planted.account', resets_at: 'planted.account' }] } };
  for (const plan of [{}, { signIn: { loggedIn: 'planted.account@example.com' } }, { signIn: { text: 'planted.account@example.com' } }, { signIn: { loginExpiresAt: 'planted.account' } }, { usage: { report } }, { usage: { text: 'planted.account' } }]) {
    const { data, warnings, text } = await ask(agent, plan); assert.doesNotMatch(JSON.stringify([data, warnings, text]), planted, JSON.stringify(plan));
  }
  for (const file of filesIn(path.join(agent.home, '.wizzed'))) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), planted, file);
});

test('T4-61 an agent without a passed trial is refused, except for the trial', async t => {
  const agent = fakeAgent(t), untried = changed({ trial: undefined }), choice = { adapter: untried, model: 'm', by: 'settings' };
  await assert.rejects(run(agent.options({ choice })), { code: 'AGENT_NOT_TRIED', exitCode: 4 }); assert.deepEqual(agent.seen(), [], 'nothing was asked or started');
  const who = (level, all, settings, author = real.id) => reviewer({ project: 'p', level, author, cwd: agent.cwd }, { all, settings, versionOf: async () => ({ state: 'tested' }), first: () => ({ adapter: all[0], model: 'm' }) });
  await assert.rejects(who('ordinary', [untried]), { code: 'AGENT_NOT_TRIED' });
  const other = { ...untried, id: 'other', manifest: { ...untried.manifest, vendor: 'other' } }, both = { projects: [{ project: 'p', secondVendor: true }] };
  assert.equal((await who('protected', [real, other], both)).adapter, real, 'the agent of another maker is not taken before its trial');
  assert.equal((await who('protected', [real, { ...other, manifest: { ...other.manifest, trial: real.manifest.trial } }], both)).adapter.id, 'other');
  assert.equal((await run(agent.options({ choice, trial: true }))).outcome, 'finished');
  const said = await ask(agent, {}, untried); assert.equal(said.row.trial, null); assert.deepEqual(said.codes, ['AGENT_NOT_TRIED']); assert.match(said.text, /trial: none passed/);
});

test('T4-61 there is no second list: outside of the adapters no code names an agent that it could start', () => {
  const folders = ['core', 'install'].map(f => path.join(root, f)), word = new RegExp(`['"\`](?:${names.join('|')})['"\`]|\\b(?:${names.join('|')}):`, 'i');
  assert.ok(word.test("run(['claude'])"));
  assert.deepEqual(folders.flatMap(filesIn).filter(f => /\.js$/.test(f) && word.test(fs.readFileSync(f, 'utf8'))), []);
  for (const a of adapters.list()) assert.ok(a.manifest.trial === undefined || a.manifest.trial.version, a.id);
});
