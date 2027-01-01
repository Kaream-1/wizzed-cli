'use strict';
// R4-60: the owner's bans hold for every agent. Without their accepted file no session starts, and nobody but the owner accepts one.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent, acceptBans } = require('./fake-agent.js');
const { as } = require('./owner.js');
const { tempFolder, wz } = require('./helpers.js');
const { run } = require('../core/session.js');
const { choose } = require('../core/models.js');
const adapters = require('../core/adapters.js');
const bans = require('../core/bans.js');
const journal = require('../core/journal.js');

const PUSH = { id: 'no-push', kind: 'command', words: ['git', 'push', '--force'], why: 'It overwrites work' }, KEYS = { id: 'no-keys', kind: 'read', paths: ['**/*.pem', '~/.ssh/**'], why: 'Secrets' };
const LIST = [PUSH, KEYS, { id: 'no-settings', kind: 'change', paths: ['C:/tools/**', '/etc/**'], why: 'Not ours' }];
const place = agent => path.join(agent.home, '.wizzed', 'bans.json'), records = agent => path.join(agent.home, '.wizzed', 'records', 'bans');
const text = (list, version = 1) => JSON.stringify({ schemaVersion: 1, version, bans: list });
const fresh = agent => { fs.rmSync(place(agent), { force: true }); fs.rmSync(records(agent), { recursive: true, force: true }); };
const nothing = async agent => assert.deepEqual([agent.seen(), await journal.readAll('example-tool')], [[], []], 'nothing was started or noted');

test('T4-60 every adapter gives the session a rule for each ban, for both rights, and the journal names version and checksum', async t => {
  const agent = fakeAgent(t); acceptBans(agent.home, LIST, 4);
  for (const { id, manifest, ...adapter } of adapters.list()) {
    const choice = { adapter: { id, manifest, ...adapter }, model: manifest.models.middle, by: 'test' }, wanted = bans.translated(choice.adapter, LIST);
    assert.deepEqual(wanted.missing, [], id);
    for (const rights of ['read', 'edit']) {
      const r = await run(agent.options({ rights, choice })), { deny } = agent.seen('session').at(-1).settings.permissions;
      assert.equal(r.outcome, 'finished', r.reason);
      for (const rule of wanted.rules) assert.ok(deny.includes(rule), `${id}, ${rights}: ${rule}`);
      for (const own of ['bans.json', 'records/**']) assert.ok(deny.some(x => x.includes(own)), `${id}: no session lifts the bans itself`);
      assert.deepEqual(r.bans, { version: 4, sha256: bans.look().given.sha256 });
    }
  }
  const [{ entries }] = await journal.readAll('example-tool');
  assert.ok(entries.filter(e => e.phase === 'result').every(e => e.result.bans.version === 4 && /^[0-9a-f]{64}$/.test(e.result.bans.sha256)));
});

test('T4-60 the first adapter writes its rules as the maker describes them', () => {
  const { forbid } = adapters.get('claude'), of = (kind, x) => forbid(kind === 'command' ? { kind, words: x.split(' ') } : { kind, path: x });
  assert.deepEqual(of('command', 'git push --force'), ['Bash(git push --force)', 'Bash(git push --force *)', 'PowerShell(git push --force)', 'PowerShell(git push --force *)']);
  assert.equal(of('command', 'del C:\\x')[0], 'Bash(del C:\\\\x)');
  assert.deepEqual([['read', '**/*.pem'], ['read', '~/.ssh/**'], ['change', '/etc/**'], ['change', 'C:/tools/**']].flatMap(x => of(...x)), ['Read(//**/*.pem)', 'Read(~/.ssh/**)', 'Edit(//etc/**)', 'Edit(//c/tools/**)']);
  for (const [kind, x] of [['command', 'f (x)'], ['command', 'npm run:*'], ['command', 'a\\*'], ['read', '~/a(1)'], ['read', '~/a[1]/x'], ['change', 'C:/x ']]) assert.equal(typeof of(kind, x), 'string', x);
});

test('T4-60 an adapter that leaves one out gets no session', async t => {
  const agent = fakeAgent(t), choice = choose('build', 'ordinary'); acceptBans(agent.home, LIST);
  const lame = more => ({ ...choice, adapter: { ...choice.adapter, ...more } }), { forbid, session } = choice.adapter;
  for (const [name, more] of Object.entries({
    'says that it cannot': { forbid: b => b.path === '~/.ssh/**' ? 'not possible here' : forbid(b) }, 'says nothing': { forbid: b => b.id === 'no-push' ? undefined : forbid(b) },
    'gives an empty list': { forbid: b => b.id === 'no-push' ? [] : forbid(b) }, 'knows no bans': { forbid: undefined },
    'loses the rules on the way': { session: x => { const s = session({ ...x, forbidden: x.forbidden.slice(1) }); return s; } }, 'does not say what holds': { session: x => ({ ...session(x), forbids: undefined }) },
  })) await assert.rejects(run(agent.options({ choice: lame(more) })), { code: 'BAN_NOT_ENFORCED', exitCode: 4 }, name);
  await assert.rejects(run(agent.options({ choice: lame({ forbid: b => b.path === '~/.ssh/**' ? 'not possible here' : forbid(b) }) })), /no-keys \(not possible here\)/);
  assert.deepEqual(agent.seen('session'), []);
});

test('T4-60 missing, broken, not accepted or changed without the owner: no session, exit code 4 and the one command that helps', async t => {
  const agent = fakeAgent(t), refused = async (code, words) => assert.rejects(run(agent.options()), e => { assert.deepEqual([e.exitCode, e.code], [4, code]); assert.match(e.message, words); assert.match(e.errors[0].hint, /wz profile --bans/); return true; });
  fresh(agent); await refused('BANS_MISSING', /There is no file/);
  fs.writeFileSync(place(agent), text([PUSH])); await refused('BANS_NOT_ACCEPTED', /version 1/);
  acceptBans(agent.home, [PUSH], 2);
  fs.rmSync(place(agent)); await refused('BANS_MISSING', /Version 2 was accepted/);
  fs.writeFileSync(place(agent), text([], 2)); await refused('BANS_CHANGED', /changed without the owner/);
  fs.writeFileSync(place(agent), text([], 1)); await refused('BANS_CHANGED', /version 2 is newer/);
  fs.writeFileSync(place(agent), text([PUSH], 2) + '\n'); await refused('BANS_CHANGED', /changed/);
  fs.writeFileSync(place(agent), text([], 3)); await refused('BANS_NOT_ACCEPTED', /version 3/);
  for (const broken of ['{ "bans": ', text([{ ...PUSH, paths: ['~/x'] }]), text([PUSH, PUSH]), text([{ ...PUSH, words: ['*'] }]), text([{ ...PUSH, words: undefined }]), text([{ ...KEYS, paths: ['.env'] }]), text([{ ...KEYS, paths: ['~/a/../b'] }]), text([{ ...PUSH, words: ['git push'] }])]) {
    fs.writeFileSync(place(agent), broken); await refused('BANS_BROKEN', /cannot be read/);
  }
  fs.writeFileSync(place(agent), text([PUSH], 2));
  const file = path.join(records(agent), fs.readdirSync(records(agent)).at(-1)), before = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, before.replace('"by":"owner"', '"by": "owner"')); await refused('BANS_BROKEN', /was changed after it was written/);
  await nothing(agent);
  fs.writeFileSync(file, before); assert.equal((await run(agent.options())).outcome, 'finished');
});

test('T4-60 a new version holds from the next session on', async t => {
  const agent = fakeAgent(t), denied = () => agent.seen('session').at(-1).settings.permissions.deny.includes('Bash(git push --force)');
  await run(agent.options()); assert.equal(denied(), false);
  acceptBans(agent.home, [PUSH], 2);
  await run(agent.options()); assert.equal(denied(), true);
});

test('T4-60 what stands only in the settings of the agent still holds, and wz changes no setting', async t => {
  const agent = fakeAgent(t); agent.userSettings({ permissions: { deny: ['WebFetch', 'Bash(only-there *)'] } }); acceptBans(agent.home, [PUSH]);
  const file = path.join(agent.home, '.claude', 'settings.json'), before = fs.readFileSync(file, 'utf8');
  await run(agent.options()); await as(agent, ['profile', '--bans']);
  const { deny } = agent.seen('session')[0].settings.permissions;
  assert.ok(['WebFetch', 'Bash(only-there *)', 'Bash(git push --force)'].every(x => deny.includes(x)));
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('T4-60 a subagent never gets more rights than its session', async t => {
  const call = (name, isError) => [{ type: 'assistant', parent_tool_use_id: 'sub', message: { content: [{ type: 'tool_use', id: 'w', name, input: { file_path: 'x' } }] } }, { type: 'user', parent_tool_use_id: 'sub', message: { content: [{ type: 'tool_result', tool_use_id: 'w', is_error: isError, content: 'x' }] } }];
  const agent = fakeAgent(t), said = async (rights, events) => { agent.be({ session: { events } }); const r = await run(agent.options({ rights })); return [r.outcome, r.reason]; };
  const [outcome, reason] = await said('read', call('Write', false));
  assert.equal(outcome, 'failed'); assert.match(reason, /a subagent of it used a tool that it was not given: Write/);
  assert.deepEqual(await said('read', call('Write', true)), ['finished', null], 'a call that was refused is no use');
  assert.deepEqual(await said('read', call('Read', false)), ['finished', null]); assert.deepEqual(await said('edit', call('Write', false)), ['finished', null]);
});

test('T4-60 wz profile --bans: only a person at a terminal accepts, and sees what is new and what is no longer forbidden', async t => {
  const agent = fakeAgent(t), cwd = tempFolder(t), p = { cwd, home: agent.home }, ask = (says, more) => as(p, ['profile', '--bans'], { says, ...more }); // The folder is no project.
  fresh(agent); agent.userSettings({ permissions: { deny: ['Bash(git push --force *)', 'PowerShell(git push --force)', 'Read(//**/*.pem)', 'Edit(//c/x/**)', 'WebFetch', 'Read(near.txt)'] } });
  const alone = JSON.parse(wz(['profile', '--bans', '--json'], p).stdout);
  assert.deepEqual([alone.exitCode, alone.errors[0].code, fs.existsSync(place(agent))], [4, 'BANS_MISSING', false], 'without a person it only shows');
  assert.deepEqual(alone.data.bans.map(b => [b.kind, b.words ?? b.paths]), [['command', ['git', 'push', '--force']], ['read', ['**/*.pem']], ['change', ['C:/x/**']]]);
  assert.deepEqual(alone.data.agents[0].notInTheForm, ['WebFetch', 'Read(near.txt)']);
  const session = await ask('y', { env: { WZ_SESSION: 's', WZ_AGENT: 'a' } });
  assert.deepEqual([session.exitCode, fs.existsSync(place(agent))], [4, false], 'a session cannot accept');

  const no = await ask('n'); assert.deepEqual([no.exitCode, no.errors[0].code, bans.look().state], [3, 'NOT_AGREED', 'new']);
  const yes = await ask('y'); assert.deepEqual([yes.exitCode, yes.data.state, bans.look().state], [0, 'accepted', 'accepted']);
  assert.match(yes.shown, new RegExp(`Checksum ${yes.data.sha256}`)); assert.match(yes.shown, /git push --force/); assert.match(yes.shown, new RegExp(`checksum ${yes.data.sha256.slice(0, 12)}`));

  fs.writeFileSync(place(agent), text([KEYS], 1)); const same = await ask('y');
  assert.deepEqual([same.exitCode, same.errors[0].code, bans.look().state], [4, 'BANS_CHANGED', 'changed']); assert.match(same.errors[0].hint, /above 1/);
  fs.writeFileSync(place(agent), text([KEYS], 2)); const next = await ask('y');
  assert.equal(next.exitCode, 0); assert.match(next.shown, /NO LONGER FORBIDDEN:\n {2}command: git push --force/); assert.deepEqual(next.data.new.added, ['read: ~/.ssh/**']);

  fs.rmSync(place(agent)); assert.deepEqual([(await ask('n')).exitCode, bans.look().state], [3, 'gone']);
  assert.deepEqual([(await ask('y')).exitCode, bans.look().state, bans.look().value.version], [0, 'accepted', 2], 'what was accepted is put back');
  assert.equal(fs.readdirSync(records(agent)).length, 2);
  assert.equal(JSON.parse(wz(['profile', '--bans', '--json'], p).stdout).exitCode, 0);
  assert.equal(JSON.parse(wz(['profile', '--bans', '--check', '--json'], p).stdout).exitCode, 2);
});

test('T4-60 an empty list is allowed if the owner accepted it', async t => {
  const agent = fakeAgent(t); fresh(agent);
  assert.equal((await as(agent, ['profile', '--bans'])).exitCode, 0);
  assert.deepEqual(bans.required().bans, []); assert.equal((await run(agent.options())).outcome, 'finished');
});

test('T4-60 the installer proposes the first file and never accepts one', t => {
  const agent = fakeAgent(t), all = adapters.list(); assert.equal(bans.propose(all), false);
  fresh(agent); agent.userSettings('{ broken'); assert.throws(() => bans.propose(all), { code: 'BANS_UNREADABLE', exitCode: 4 }); assert.equal(fs.existsSync(place(agent)), false);
  agent.userSettings({ permissions: { deny: ['Bash(gh repo delete *)'] } }); assert.equal(bans.propose(all), true);
  assert.deepEqual([bans.look().state, bans.look().value.bans[0].words], ['new', ['gh', 'repo', 'delete']]);
  fs.writeFileSync(place(agent), text([PUSH])); assert.equal(bans.propose(all), true); assert.equal(fs.readFileSync(place(agent), 'utf8'), text([PUSH]), 'a file of the owner stays');
  acceptBans(agent.home, [PUSH]); fs.rmSync(place(agent)); assert.equal(bans.propose(all), true); assert.equal(bans.look().state, 'gone');
});

test('T4-60 wz doctor names how the file stands and what differs from the settings of an agent', t => {
  const agent = fakeAgent(t), all = adapters.list(), codes = () => { const r = bans.report(all); return [r.errors.map(e => e.code), r.warnings.map(w => w.code)]; };
  assert.deepEqual(codes(), [[], []]);
  agent.userSettings({ permissions: { deny: ['Bash(only-there *)', 'PowerShell(only-there *)'] } }); acceptBans(agent.home, [PUSH], 2);
  const { warnings } = bans.report(all); assert.deepEqual(codes(), [[], ['BANS_DIFFER', 'BANS_DIFFER']]);
  assert.match(warnings[0].message, /command: only-there/); assert.doesNotMatch(warnings[1].message, /only a part/); assert.match(warnings[1].message, /command: git push --force/);
  acceptBans(agent.home, [{ ...PUSH, words: ['only-there'] }, { ...KEYS, id: 'odd', paths: ['~/a(1)'] }], 3); assert.deepEqual(codes()[1], ['BAN_NOT_ENFORCED', 'BANS_DIFFER']);
  // One shell, or only the exact text, is less than the ban.
  for (const [deny, less] of [[['Bash(git push --force *)'], true], [['Bash(git push --force *)', 'PowerShell(git push --force)'], true], [['Bash(git push --force *)', 'PowerShell(git push --force *)'], false]]) {
    agent.userSettings({ permissions: { deny } }); acceptBans(agent.home, [PUSH], 4);
    const said = bans.report(all).warnings; assert.deepEqual(said.map(w => w.code), less ? ['BANS_DIFFER'] : [], deny.join()); if (less) assert.match(said[0].message, /only a part of it.*git push --force/);
  }
  agent.userSettings({ permissions: { deny: ['Read(//c/)', 'Edit(//**/)', 'Read(~/a[1]/x)'] } }); assert.deepEqual(adapters.get('claude').settingsBans(process.env).bans, [], 'what the form cannot say spoils no proposal');
  agent.userSettings({ permissions: { deny: ['Bash(only-there *)'] } });
  fs.rmSync(place(agent)); assert.deepEqual(codes(), [['BANS_MISSING'], []]);
  fresh(agent); assert.deepEqual(codes(), [[], ['BANS_MISSING']]);
});

test('T4-60 wz doctor names the tool servers of a session started by hand, and nothing else of their files', t => {
  const agent = fakeAgent(t), { toolServers } = require('../core/doctor.js'), own = path.join(process.env.CLAUDE_CONFIG_DIR ?? agent.home, '.claude.json'), said = (root = agent.cwd, all) => toolServers(root, all).warnings;
  assert.deepEqual(said(), [], 'no file, no word');
  const secret = { command: 'x', env: { TOKEN: 'planted-secret' } };
  fs.writeFileSync(own, JSON.stringify({ oauthAccount: { emailAddress: 'planted-person' }, mcpServers: { mail: secret }, projects: { [agent.cwd.replaceAll('\\', '/')]: { mcpServers: { shop: secret } }, '/elsewhere': { mcpServers: { foreign: secret } } } }));
  fs.writeFileSync(path.join(agent.cwd, '.mcp.json'), JSON.stringify({ mcpServers: { 'from\u001b[31mfile': secret } }));
  const [one, ...rest] = said();
  assert.deepEqual([one.code, rest], ['TOOL_SERVERS', []]);
  for (const part of ['mail (every project)', 'shop (this project)', 'from?[31mfile (the file .mcp.json of this project)']) assert.ok(one.message.includes(part), part);
  assert.doesNotMatch(JSON.stringify(one), /planted|foreign/);
  assert.match(said(null)[0].message, /: mail \(every project\)$/, 'outside of a project');
  for (const odd of ['[]', 'null', '{"mcpServers":[1]}', '{"mcpServers":"a","projects":{"/x":null}}']) { fs.writeFileSync(own, odd); assert.deepEqual(said(null), [], odd); }
  fs.writeFileSync(own, '{ "planted-secret": ');
  const [bad] = said(); assert.equal(bad.code, 'TOOL_SERVERS_UNREADABLE'); assert.doesNotMatch(bad.message, /planted/);
  assert.deepEqual(said(agent.cwd, [{ id: 'other' }]), [], 'an adapter may leave it out');
});

test('T4-60 a program that starts sessions by itself goes on as before until the first yes, and starts nothing when the bans do not hold', t => {
  const agent = fakeAgent(t), a = adapters.get('claude'), own = { own: true };
  fresh(agent); assert.deepEqual([bans.shut(a, own), bans.rulesFor(a)], [null, []]);
  fs.writeFileSync(place(agent), text([PUSH])); assert.equal(bans.shut(a, own), null, 'a proposal alone changes nothing');
  acceptBans(agent.home, [PUSH]); assert.equal(bans.shut(a), null); assert.ok(bans.rulesFor(a).includes('Bash(git push --force)'));
  assert.match(bans.shut(a, own), /keeps only to the settings of the agent.*git push --force/); assert.match(bans.shut(undefined), /no adapter/);
  agent.userSettings({ permissions: { deny: ['Bash(git push --force *)'] } }); assert.equal(bans.shut(a, own), null);
  fs.writeFileSync(place(agent), text([])); assert.match(bans.shut(a), /changed without the owner/);
});
