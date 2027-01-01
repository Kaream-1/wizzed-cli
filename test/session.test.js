'use strict';
// Spec 02, sections 3.1 and 9: how a session starts, which rights it gets, and how it ends if something goes wrong.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { startWz } = require('./helpers.js');
const { run, placeOf } = require('../core/session.js');
const adapters = require('../core/adapters.js');
const journal = require('../core/journal.js');

const after = (words, name) => words[words.indexOf(name) + 1];
// No session lifts the bans itself (R4-60), and none reads what it is tested with (E3-08). What it may not do to the records is in the floor already.
const OWN = ['Edit(~/.wizzed/bans.json)', 'Read(~/.wizzed/records/hidden/**)', 'Read(~/.wizzed/records/exams/**)', 'Read(~/.wizzed/records/milestones/**)', 'Read(~/.wizzed/state/sessions/**)'];
const alive = id => { try { process.kill(id, 0); return true; } catch { return false; } };
const until = async (what, limit = 20_000) => { for (const end = Date.now() + limit; Date.now() < end;) { if (what()) return true; await new Promise(r => setTimeout(r, 20)); } return false; };

test('session: the task arrives unchanged, the program works in its folder, and wz keeps the output', async t => {
  const agent = fakeAgent(t), task = 'say "yes" & stop | 100 % ^ <ok>\nsecond line, größer\n', r = await run(agent.options({ task })), [s] = agent.seen('session');
  assert.deepEqual([r.outcome, r.reason, r.exitCode, r.ended, r.answer, r.refused, r.warnings], ['finished', null, 0, 'normal', 'done', 0, []]);
  assert.deepEqual([s.input, fs.realpathSync.native(s.cwd)], [task, agent.cwd]);
  assert.equal(r.log, placeOf(r.session).log);
  assert.match(fs.readFileSync(r.log, 'utf8'), /"subtype":"success"/);
  assert.ok(!JSON.stringify(await journal.readAll('example-tool')).includes('"done"'), 'the answer does not stand in the journal');
});

test('session: rights', async t => {
  const agent = fakeAgent(t);
  agent.userSettings({ permissions: { deny: ['Read(//secret/**)', 'Bash(git push origin main)'], allow: ['Bash'] }, hooks: { Stop: [] }, env: { A: '1' } });
  await run(agent.options({ rights: 'read', refuse: [['git', 'push']] }));
  await run(agent.options({ rights: 'edit' }));
  const [read, edit] = agent.seen('session'), tools = s => after(s.words, '--tools').split(',');
  await t.test('"read" has no tool that writes, "edit" has them', () => {
    for (const name of ['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell']) assert.deepEqual([tools(read).includes(name), tools(edit).includes(name)], [false, true], name);
  });
  await t.test('what is always forbidden, what the user forbids and what the step forbids all count. Nothing else of the user is taken over', () => {
    const floor = adapters.list()[0].manifest.permissionFloor;
    for (const always of ['Read(//**/.env)', 'Edit(~/.wizzed/records/**)', 'Bash(git push --force *)']) assert.ok(floor.includes(always), always);
    assert.deepEqual(read.settings.permissions.deny, [...floor, 'Read(//secret/**)', 'Bash(git push origin main)', ...OWN, 'Bash(git push)', 'Bash(git push *)', 'PowerShell(git push)', 'PowerShell(git push *)']);
    assert.deepEqual(edit.settings.permissions.deny, [...floor, 'Read(//secret/**)', 'Bash(git push origin main)', ...OWN]);
    for (const s of [read, edit]) {
      assert.deepEqual([Object.keys(s.settings).sort(), s.settings.permissions.allow], [['autoMemoryEnabled', 'permissions'], undefined]);
      assert.equal(after(s.words, '--setting-sources'), '');
    }
  });
  await t.test('nobody is asked, and the check of permissions cannot be switched off', () => {
    for (const s of [read, edit]) assert.deepEqual([after(s.words, '--permission-prompts'), s.settings.permissions.disableBypassPermissionsMode], ['none', 'disable']);
  });
  await assert.rejects(run(agent.options({ rights: 'all' })), { code: 'WRONG_USE', exitCode: 2 });
});

// Spec 00, section 3.1, row "Secrets": sample files of each group, on Windows, macOS and Linux. And what has to stay open, because work needs it.
const CLOSED = {
  'keys and agents': ['work/app/.env', 'work/app/.env.local', 'work/app/server.pem', 'work/app/server.key', '.ssh/config', 'keys/id_rsa', 'keys/id_ed25519', '.claude/.credentials.json', '.codex/auth.json', '.local/share/opencode/auth.json'],
  'code platform': ['.git-credentials', '.config/git/credentials', '.config/gh/hosts.yml', 'AppData/Roaming/GitHub CLI/hosts.yml', '.config/glab-cli/config.yml', 'AppData/Local/glab-cli/config.yml'],
  'package managers': ['.npmrc', '.yarnrc.yml', '.config/pnpm/auth.ini', '.pypirc', 'AppData/Roaming/pip/pip.ini', '.config/pip/pip.conf', '.config/pypoetry/auth.toml', '.nuget/NuGet/NuGet.Config', 'AppData/Roaming/NuGet/NuGet.Config', '.cargo/credentials.toml', '.cargo/credentials', '.m2/settings.xml', '.m2/settings-security.xml', '.gradle/gradle.properties'],
  clouds: ['.aws/credentials', '.azure/msal_token_cache.json', '.config/gcloud/credentials.db', 'AppData/Roaming/gcloud/credentials.db', '.kube/config', '.terraformrc', '.terraform.d/credentials.tfrc.json', 'AppData/Roaming/terraform.rc', 'AppData/Roaming/terraform.d/credentials.tfrc.json', '.docker/config.json'],
  'netrc and GnuPG': ['.netrc', '_netrc', '.gnupg/private-keys-v1.d/a.key', '.gnupg/secring.gpg', 'AppData/Roaming/gnupg/secring.gpg'],
  'password stores': ['notes/mine.kdbx', '.password-store/shop.gpg', '.local/share/keyrings/login.keyring', 'Library/Keychains/login.keychain-db', 'AppData/Roaming/Microsoft/Credentials/A1', 'AppData/Local/Microsoft/Vault/a/b.vcrd', '.config/op/config', 'AppData/Roaming/Bitwarden CLI/data.json', 'Library/Application Support/Bitwarden CLI/data.json'],
  browsers: ['AppData/Local/Google/Chrome/User Data/Default/Login Data', 'Library/Application Support/Google/Chrome/Default/Cookies', '.config/google-chrome/Default/Cookies', 'AppData/Local/Microsoft/Edge/User Data/Default/Login Data', 'AppData/Roaming/Mozilla/Firefox/Profiles/a.default/logins.json', 'Library/Application Support/Firefox/Profiles/a.default/logins.json', '.mozilla/firefox/a.default/logins.json', 'Library/Cookies/Cookies.binarycookies'],
};
const OPEN = ['work/app/.npmrc', 'work/app/src/environment.js', 'work/app/gradle.properties', '.nuget/packages/a/a.nuspec', '.cargo/registry/src/a/lib.rs', '.m2/repository/a/a.pom', '.gradle/caches/a.bin', '.gitconfig', 'AppData/Local/Temp/a/b.js', 'AppData/Local/ms-playwright/a/b.js', 'AppData/Local/Microsoft/a.txt'];
test('session: the permission floor closes every place where sign-ins lie, and leaves open what work needs', () => {
  const rules = adapters.list()[0].manifest.permissionFloor.flatMap(r => /^Read\((.+)\)$/.exec(r)?.[1] ?? []);
  // "~/" is the home folder, "//" the root, "**" any folders, "*" any text without "/".
  const closed = rules.map(r => new RegExp(`^${r.replace(/^~\//, '/home/').replace(/^\/\//, '/').split(/(\*\*\/|\*\*|\*)/).map(p => ({ '**/': '(.*/)?', '**': '.*', '*': '[^/]*' })[p] ?? p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('')}$`)), hit = f => closed.some(c => c.test(`/home/${f}`));
  for (const [group, files] of Object.entries(CLOSED)) assert.deepEqual(files.filter(f => !hit(f)), [], `${group}: open`);
  assert.deepEqual(OPEN.filter(hit), [], 'closed without need');
  assert.equal(new Set(rules).size, rules.length, 'a rule stands twice');
});

test('session: settings of the user that cannot be read stop the start, because a refusal could be missing', async t => {
  const agent = fakeAgent(t);
  for (const text of ['{ "permissions": ', { permissions: { deny: 'Bash' } }]) {
    agent.userSettings(text);
    await assert.rejects(run(agent.options()), { code: 'SESSION_NOT_READY', exitCode: 4 });
  }
  assert.deepEqual([agent.seen('session'), await journal.readAll('example-tool')], [[], []]);
});

test('session: the time limit and a stop from outside end it, and leave no program behind', async t => {
  const agent = fakeAgent(t, { session: { hang: true, child: true, end: null } }), child = path.join(agent.folder, 'child');
  const gone = async () => { for (const id of [agent.seen('session').at(-1).process, +fs.readFileSync(child, 'utf8')]) assert.ok(await until(() => !alive(id), 2000), `${id} still runs`); fs.rmSync(child); };
  const late = await run(agent.options({ seconds: 8 }));
  assert.deepEqual([late.outcome, late.reason, late.ended, late.exitCode], ['stopped', 'stopped after 8 seconds', 'timeout', 6]);
  assert.equal(late.usage.after.status, 'ok', 'the usage is read after a stop too');
  await gone();
  // On a full computer the start alone can take more than 20 seconds. The session ends in every case: left alone, it would break the next tests.
  const stop = new AbortController(), running = run(agent.options({ signal: stop.signal }));
  running.catch(() => {}); // The line with `await` reports it.
  let cut;
  try { assert.ok(await until(() => fs.existsSync(child) && fs.readFileSync(child, 'utf8'), 60_000), 'the session did not start within 60 seconds'); } finally { stop.abort(); cut = await running; }
  assert.deepEqual([cut.outcome, cut.reason, cut.ended, cut.exitCode, cut.refused], ['stopped', 'stopped from outside', 'stopped', 5, null]);
  await gone();
  assert.deepEqual((await journal.readAll('example-tool'))[0].entries.map(e => e.phase), ['intent', 'result', 'intent', 'result']);
});

test('session: an end that is not clean has its name, its reason and its exit code', async t => {
  const agent = fakeAgent(t), rejected = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } };
  for (const [session, outcome, reason, exitCode] of [
    [{ events: [rejected], end: null, exit: 1 }, 'limit', 'the limit of the plan is reached', 6],
    [{ end: null }, 'unavailable', 'the session ended without a result', 5],
    [{ exit: 3 }, 'failed', 'the program ended with exit code 3', 5], // It had reported a good result.
  ]) await t.test(reason, async () => {
    agent.be({ session });
    const r = await run(agent.options());
    assert.deepEqual([r.outcome, r.reason, r.exitCode], [outcome, reason, exitCode]);
  });
});

test('session: only a clean result is "finished", and a missing number is not zero', () => {
  const [adapter] = adapters.list(), init = { type: 'system', subtype: 'init', session_id: 'a', tools: ['Read'] }, end = { type: 'result', subtype: 'success', is_error: false };
  const rejected = { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } };
  const of = (...events) => adapter.result(events.map(e => typeof e === 'string' ? e : JSON.stringify(e)).join('\n'), { rights: 'read', sessionId: 'a' });
  const is = (events, outcome, reason) => { const r = of(...events); assert.equal(r.outcome, outcome, JSON.stringify(events)); assert.match(String(r.reason), reason); };
  is([init, end], 'finished', /^null$/);
  assert.deepEqual([of(init, end).refused, of(init, end).subagents, of(init, end).tokens], [null, null, null]);
  assert.equal(of(init, { ...end, modelUsage: { a: { inputTokens: 1 } } }).tokens, null);
  is([init, rejected, end], 'finished', /^null$/); // It went on after a wait.
  is([init, rejected, { ...end, is_error: true }], 'limit', /limit of the plan/);
  is([init, { ...end, is_error: true, api_error_status: 429 }], 'limit', /limit of the plan/);
  is([init, { ...end, subtype: 'error_max_turns', is_error: true }], 'failed', /error_max_turns/);
  is([init, { ...end, is_error: true, api_error_status: 500 }], 'failed', /service or the network failed: 500$/);
  assert.deepEqual([500, 400].map(n => of(init, { ...end, is_error: true, api_error_status: n }).outside ?? false), [true, false]);
  assert.equal(of(init, { ...end, is_error: true, result: 'API Error: Connection error.' }).outside, true);
  assert.equal(of({ ...init, tools: ['Read', 'Edit'] }, end).excess, true);
  is([init, { type: 'result' }], 'failed', /reports an error/);
  is([{ ...init, session_id: 'other' }, end], 'failed', /another session/);
  is([{ ...init, tools: ['Read', 'Edit'] }, end], 'failed', /more rights than it was given: Edit/);
  is([{ ...init, tools: undefined }, end], 'failed', /no list of tools/);
  is([init, '{"type":"result","subtype":"succ'], 'unavailable', /without a result/);
  is([end], 'unavailable', /did not report the start/);
  is(['null', '7', 'text'], 'unavailable', /did not report the start/);
});

test('adapters: the version of the program is named and compared with the tested ones', async t => {
  const agent = fakeAgent(t), [adapter] = adapters.list(), { min, maxTested } = adapter.manifest.agentVersions, cwd = agent.cwd;
  const last = (v, by) => v.replace(/\d+$/, n => +n + by), state = async plan => { agent.be(plan); return adapters.versionOf(adapter, { cwd }); };
  assert.deepEqual(await state({ version: `${min} (x)` }), { version: min, state: 'tested' });
  assert.deepEqual(await state({ version: maxTested }), { version: maxTested, state: 'tested' });
  assert.equal((await state({ version: last(maxTested, 1) })).state, 'newer');
  assert.equal((await state({ version: last(min, -1) })).state, 'older');
  assert.deepEqual(await state({ version: 'no number' }), { version: null, state: 'unknown' });
  assert.deepEqual(await state({ versionExit: 1 }), { version: null, state: 'unknown' });
  assert.deepEqual(await adapters.versionOf(adapter, { cwd, env: { PATH: cwd } }), { version: null, state: 'absent' });
  assert.throws(() => adapters.get('nobody'), { code: 'UNKNOWN_AGENT', exitCode: 4 });
});

test('adapters: the doctor names the program of the agent, and none has to be here', async t => {
  const agent = fakeAgent(t), before = ['--require', path.join(__dirname, 'fake-engines.js')], env = { TEST_ENGINES: JSON.stringify({ schemaVersion: 1, engines: [] }) };
  const [{ id, manifest }] = adapters.list(), doctor = async plan => { agent.be(plan); return JSON.parse((await startWz(['doctor', '--json'], { cwd: agent.cwd, home: agent.home, before, env })).stdout); };
  for (const [plan, state, code] of [[{ version: manifest.agentVersions.maxTested }, 'tested', null], [{ version: '1.0.0' }, 'older', 'AGENT_OLD'], [{ version: 'none' }, 'unknown', 'AGENT_UNKNOWN']]) {
    const said = await doctor(plan), own = said.warnings.filter(w => w.code.startsWith('AGENT_'));
    assert.deepEqual([said.exitCode, said.data.agents.map(a => [a.id, a.state]), own.map(w => w.code)], [0, [[id, state]], code ? [code] : []]);
  }
  assert.equal(agent.seen().length, 0, 'the doctor starts no session and asks for no usage');
});
