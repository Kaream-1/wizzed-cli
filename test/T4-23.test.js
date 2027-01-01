'use strict';
// R4-23: a session that starts by itself works in a proven isolation, and reaches only the copy of the worktree, its tools and the named addresses.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { fakeIsolation } = require('./fake-isolation.js');
const { git } = require('./helpers.js');
const { run } = require('../core/session.js');
const { ledgerOf } = require('./budget-ledger.js');

// The owner gave this project a part of the plan, without which nothing starts by itself (R4-08).
const device = agent => ledgerOf(agent.home, { weeklySharePercent: 80 });
// What the session does inside: `text` is the body of an async function with fs, path, git(...words) and note.
function works(agent, text, more = {}) {
  const file = path.join(agent.folder, 'works.js');
  fs.writeFileSync(file, `const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const git = (...w) => { const r = spawnSync('git', w, { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return r.stdout.trim(); };
module.exports = async ({ folder, note }) => { ${text} };`);
  agent.be({ session: { run: file, ...more } });
}

test('T4-23 a session by itself works on a copy, and its commits and files come out', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent), { cwd } = agent, began = git(cwd, 'rev-parse', 'HEAD');
  device(agent);
  fs.writeFileSync(path.join(cwd, 'open.txt'), 'not committed\n');
  process.env.WZ_TEST_SECRET = 'planted'; // fakeAgent puts the variables back.
  works(agent, `fs.writeFileSync('made.txt', fs.readFileSync('open.txt', 'utf8') + 'inside\\n'); git('add', 'made.txt'); git('commit', '-qm', 'Made inside'); fs.writeFileSync('later.txt', 'left open\\n'); fs.rmSync('start.txt'); fs.writeFileSync(path.join(folder, 'remotes'), git('remote'));`);
  const r = await run(agent.options({ ...wall.alone, where: { project: 'example-tool' } })), [s] = agent.seen('session');
  assert.deepEqual([r.outcome, r.reason, r.warnings], ['finished', null, []]);
  assert.ok(s.cwd.includes(wall.made[0].name), s.cwd);
  assert.equal(git(cwd, 'log', '-1', '--format=%s %P'), `Made inside ${began}`);
  assert.equal(git(cwd, 'symbolic-ref', '--short', 'HEAD'), 'main');
  assert.deepEqual(git(cwd, 'status', '--porcelain').split('\n').map(l => l.trim()).sort(), ['?? later.txt', '?? open.txt', 'D start.txt']);
  assert.equal(fs.readFileSync(path.join(cwd, 'made.txt'), 'utf8').replaceAll('\r', ''), 'not committed\ninside\n');
  assert.equal(fs.readFileSync(path.join(agent.folder, 'remotes'), 'utf8'), '', 'there is no remote repository inside');
  assert.equal(git(cwd, 'for-each-ref', 'refs/wz/'), '', 'nothing of the way stays behind');
  assert.deepEqual([wall.made.length, wall.ended], [1, [wall.made[0].name]]);
  await t.test('it gets none of the variables of this device, and is told where it is', () => {
    assert.ok(!('WZ_TEST_SECRET' in s.env)); assert.equal(s.env.WZ_SESSION, r.session);
    assert.match(s.input, /^You work in an isolated place\./); assert.ok(s.input.endsWith('say "yes" & stop\n'));
  });
  await t.test('the record names the isolation and what was tried', () => assert.deepEqual([r.isolation.name, r.isolation.addresses, r.isolation.tried.addresses], [wall.made[0].name, ['api.anthropic.com:443', 'claude.ai:443', 'platform.claude.com:443'], 4]));
});

test('T4-23 what a session writes into the settings and hooks of Git stays inside', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent), { cwd } = agent; device(agent);
  works(agent, `fs.mkdirSync('.git/hooks', { recursive: true }); fs.writeFileSync('.git/hooks/post-commit', '#!/bin/sh\\ntouch hook-ran\\n', { mode: 0o755 }); git('config', 'core.fsmonitor', 'touch monitor-ran'); git('config', 'core.fsmonitor', 'false'); fs.writeFileSync('a.txt', 'a\\n'); git('add', 'a.txt'); git('commit', '-qm', 'A'); git('branch', 'other'); git('tag', 'v1');`);
  assert.equal((await run(agent.options(wall.alone))).outcome, 'finished');
  assert.ok(!fs.existsSync(path.join(cwd, '.git', 'hooks', 'post-commit')));
  assert.doesNotMatch(fs.readFileSync(path.join(cwd, '.git', 'config'), 'utf8'), /fsmonitor/);
  assert.deepEqual([git(cwd, 'branch', '--format=%(refname:short)'), git(cwd, 'tag')], ['main', '']);
});

test('T4-23 nothing is overwritten that somebody changed outside meanwhile, and the work is kept', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent), { cwd } = agent, began = git(cwd, 'rev-parse', 'HEAD'); device(agent);
  works(agent, `fs.writeFileSync('start.txt', 'inside\\n'); git('commit', '-qam', 'Inside'); fs.writeFileSync(${JSON.stringify(path.join(cwd, 'start.txt'))}, 'outside\\n');`);
  const r = await run(agent.options(wall.alone));
  assert.deepEqual([r.outcome, r.exitCode, git(cwd, 'rev-parse', 'HEAD'), fs.readFileSync(path.join(cwd, 'start.txt'), 'utf8')], ['failed', 5, began, 'outside\n']);
  const kept = r.reason.match(/the worktree was changed meanwhile/) && git(cwd, 'for-each-ref', '--format=%(refname)', 'refs/wz/isolation/').split('\n').find(n => n.endsWith('/left'));
  assert.equal(git(cwd, 'show', `${kept}:start.txt`), 'inside');
});

test('T4-23 a session that is cut off leaves its work too', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent), { cwd } = agent; device(agent);
  works(agent, `fs.writeFileSync('half.txt', 'half\\n'); fs.writeFileSync(path.join(folder, 'there'), '');`, { hang: true, end: null });
  const stop = new AbortController(), look = setInterval(() => { if (fs.existsSync(path.join(agent.folder, 'there'))) stop.abort(); }, 100); t.after(() => clearInterval(look));
  const r = await run(agent.options({ ...wall.alone, signal: stop.signal }));
  assert.equal(r.outcome, 'stopped'); assert.equal(fs.readFileSync(path.join(cwd, 'half.txt'), 'utf8').trim(), 'half');
});

test('T4-23 a reading session gets a copy of its other folders, and brings nothing out', async t => {
  const agent = fakeAgent(t), wall = fakeIsolation(t, agent), { cwd } = agent, { tempFolder } = require('./helpers.js'), more = tempFolder(t); device(agent);
  fs.mkdirSync(path.join(more, 'a')); fs.writeFileSync(path.join(more, 'a', 'b.txt'), 'other\n');
  works(agent, `const at = note.words[note.words.indexOf('--add-dir') + 1]; fs.writeFileSync(path.join(folder, 'read'), fs.readFileSync(path.join(at, 'a', 'b.txt'), 'utf8')); fs.writeFileSync('no.txt', 'no');`);
  assert.equal((await run(agent.options({ ...wall.alone, rights: 'read', folders: [more] }))).outcome, 'finished');
  assert.equal(fs.readFileSync(path.join(agent.folder, 'read'), 'utf8'), 'other\n'); assert.ok(!fs.existsSync(path.join(cwd, 'no.txt')));
});
