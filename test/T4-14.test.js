'use strict';
// R4-14: a session has no credential of the environment, and the names of what was removed are listed.
const test = require('node:test'), assert = require('assert');
const { fakeAgent } = require('./fake-agent.js');
const { run } = require('../core/session.js');
const { clean } = require('../core/clean-env.js');
const journal = require('../core/journal.js');

const VALUE = 'planted-value-7f3a';

test('T4-14 the session does not see a planted variable, and only its name is told', async t => {
  const agent = fakeAgent(t), planted = { DATABASE_URL: `x://${VALUE}`, SOME_UNUSUAL_NAME: VALUE, ANTHROPIC_API_KEY: VALUE, HTTPS_PROXY: `http://user:${VALUE}@proxy.invalid` };
  const r = await run(agent.options({ env: { ...process.env, ...planted, NO_PROXY: 'localhost' } }));
  assert.equal(r.outcome, 'finished', r.reason);
  for (const s of agent.seen()) {
    assert.ok(!JSON.stringify(s).includes(VALUE), `${s.kind} sees the value`);
    for (const name of Object.keys(planted)) assert.equal(s.env[name], undefined, `${s.kind}: ${name}`);
    assert.equal(s.env.NO_PROXY, 'localhost');
  }
  for (const name of Object.keys(planted)) assert.ok(r.removed.includes(name), `${name} is not listed`);
  const all = JSON.stringify([r, await journal.readAll('example-tool')]);
  assert.ok(!all.includes(VALUE));
  assert.deepEqual((await journal.readAll('example-tool'))[0].entries[1].result.removed, r.removed);
});

test('T4-14 the session knows who it is, and not who started wz', async t => {
  const agent = fakeAgent(t), r = await run(agent.options({ env: { ...process.env, WZ_SESSION: 'the one before', WZ_AGENT: 'another' } })), [{ env }] = agent.seen('session');
  assert.deepEqual([env.WZ_SESSION, env.WZ_AGENT, env.WZ_MODEL, env.WZ_PROCESS], [r.session, r.agent, r.model, String(process.pid)]);
});

test('T4-14 only known names pass, whatever a name looks like', () => {
  const env = { PATH: 'a', Path: 'b', LC_ALL: 'c', PATH_TOKEN: 'd', MY_PATH: 'e', GOPATH: 'f', KEPT: 'g', lang: 'h', ALL_PROXY: 'socks5://u:p@host', NO_PROXY: 'a@b' };
  const r = clean(env, { keep: ['kept'], set: { NEW: '1' } });
  assert.deepEqual(r, { env: { PATH: 'a', Path: 'b', LC_ALL: 'c', GOPATH: 'f', KEPT: 'g', lang: 'h', NO_PROXY: 'a@b', NEW: '1' }, removed: ['ALL_PROXY', 'MY_PATH', 'PATH_TOKEN'] });
});
