'use strict';
// R4-01: each package runs in a new session and a new worktree, and the next starts only after the last is closed.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs');
const { runProject, NAME } = require('./run-project.js');

test('T4-01 three packages: three sessions, three worktrees, no overlap', async t => {
  const names = ['p-1', 'p-2', 'p-3'], p = await runProject(t, { packages: Object.fromEntries(names.map(n => [n, {}])), work: names.map(n => ({ files: { [`${n}/a.txt`]: n } })) });
  const done = [];
  for (const n of names) done.push(p.ok(await p.run(n)).data);
  const started = p.agent.seen('session');
  assert.equal(started.length, 3);
  for (const list of [done.map(d => d.session.id), done.map(d => d.worktree), done.map(d => d.branch), done.map(d => d.claimId), started.map(s => s.env.WZ_SESSION), started.map(s => fs.realpathSync.native(s.cwd))]) assert.equal(new Set(list).size, 3, list.join());
  done.forEach((d, i) => {
    assert.equal(fs.realpathSync.native(started[i].cwd), fs.realpathSync.native(d.worktree));
    assert.equal(d.branch, `wz/${names[i]}/${d.claimId.slice(0, 8)}`);
    assert.deepEqual([d.state, d.push.state, p.remoteHead(d.branch)], ['finished', 'pushed', d.commit]);
    assert.ok(fs.existsSync(d.worktree), 'it stays for the owner');
  });
  // From the claim to the release, one after the other.
  const times = await Promise.all(names.map(async n => { const all = await p.entries(n); return [all[0], all.at(-1)]; }));
  for (const [first, last] of times) assert.deepEqual([first.action, last.action, last.phase], ['claim', 'release', 'result']);
  for (let i = 1; i < 3; i++) assert.ok(times[i - 1][1].at <= times[i][0].at);
  assert.equal(p.git('status', '--porcelain'), '', 'the folder of the owner stays as it was');
  assert.deepEqual(p.known(await p.wz(null, 'state')), { 'p-1': 'verified', 'p-2': 'verified', 'p-3': 'verified' });
});

test('T4-01 a second run waits for nobody: it is refused as long as the first one lives', async t => {
  const p = await runProject(t, { packages: { 'p-1': {}, 'p-2': {} } }), file = p.at('state', 'runs', `${NAME}.json`);
  fs.mkdirSync(p.at('state', 'runs'), { recursive: true });
  const other = at => fs.writeFileSync(file, JSON.stringify({ project: NAME, package: 'p-2', process: process.pid, at }));
  other(new Date().toISOString());
  const r = await p.run();
  assert.deepEqual([r.exitCode, r.errors[0].code, p.agent.seen().length, p.claimed()], [3, 'RUN_ACTIVE', 0, false]);
  other('2020-01-01T00:00:00.000Z'); // Written by another program that had this number.
  p.ok(await p.run());
  assert.equal(fs.existsSync(file), false);
});
