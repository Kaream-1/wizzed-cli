'use strict';
// For the tests with two real devices and a real Git host. They run only where WZ_REAL_DEVICES names a file (docs/develop.md):
//   { "repository": "<address>", "devices": [{ "name", "run": [<words that start Node on the device>], "source": "<this repository there>" }] }
const fs = require('fs'), path = require('path'), assert = require('assert');
const { execFileSync, spawn } = require('child_process');
const { tempFolder } = require('./helpers.js');
const { makeProject } = require('./sample-project.js');

const file = process.env.WZ_REAL_DEVICES, skip = !file && 'no second device: WZ_REAL_DEVICES names none';
// Not the one of helpers.js: this one signs in as the person does, and never asks.
const git = (...words) => execFileSync('git', ['-c', 'credential.interactive=false', ...words], { encoding: 'utf8', timeout: 60_000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).trim();

function startDevice(t, { name, run, source }, repository) {
  const child = spawn(run[0], [...run.slice(1), `${source}/test/real-device.js`, name, repository], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true }), waiting = new Map();
  let next = 0, gone = null;
  const closed = new Promise(done => child.once('close', code => { gone = new Error(`the device ${name} ended with ${code}`); for (const w of waiting.values()) w.reject(gone); done(); }));
  t.after(() => { child.stdin.end(); return closed; });
  child.stdin.on('error', () => {});
  require('readline').createInterface({ input: child.stdout }).on('line', line => { const { id, ...a } = JSON.parse(line), w = waiting.get(id); waiting.delete(id); if (a.failed) w.reject(new Error(a.failed)); else w.resolve({ name, ...a }); });
  const ask = job => new Promise((resolve, reject) => { if (gone) return reject(gone); waiting.set(++next, { resolve, reject }); child.stdin.write(JSON.stringify({ id: next, ...job }) + '\n'); });
  return { name, ask, claim: (claim, wait) => ask({ claim, wait }), cut: (way, branch) => ask({ cut: way, branch }), wz: (words, env, at) => ask({ wz: words, env, at }) };
}

// The devices, with a project name that nobody used before. These tests delete no branch at the host themselves: what is left there stays, for
// the owner of the test repository to remove.
function realDevices(t) {
  const { repository, devices } = JSON.parse(fs.readFileSync(file, 'utf8')), project = `t-${Date.now().toString(36)}-${process.pid}`;
  assert.ok(devices.length >= 2, `${file} names fewer than two devices`);
  const refs = (...of) => new Map(git('ls-remote', repository, ...of).split('\n').filter(Boolean).map(l => l.split('\t').reverse()));
  const ref = name => `refs/heads/claims/${project}/${name}`, all = `refs/heads/claims/${project}/*`;
  const started = devices.map(d => startDevice(t, d, repository));
  // The claims as the host has them: { <package>: claim }
  const there = () => {
    const store = tempFolder(t); git('init', '-q', '--bare', '--template=', store);
    if (!refs(all).size) return {};
    git('-C', store, 'fetch', '-q', repository, `${all}:refs/heads/*`);
    return Object.fromEntries(git('-C', store, 'for-each-ref', '--format=%(refname:short)').split('\n').map(n => [n, JSON.parse(git('-C', store, 'show', `${n}:claim.json`))]));
  };
  return { repository, project, devices: started, ref, refs, there };
}

// The same with a small project on a branch of its own at the host, and a clone of it on each device.
async function withProject(t, change = () => {}) {
  const made = realDevices(t), branch = `project/${made.project}`, first = makeProject(path.join(tempFolder(t), 'first'), p => { p.project = made.project; p.targetBranch = branch; change(p); });
  git('-C', first, 'push', '-q', made.repository, `main:refs/heads/${branch}`);
  await Promise.all(made.devices.map(async d => {
    const r = await d.ask({ clone: true, from: made.repository, branch }); assert.equal(r.exitCode, 0, r.stderr);
    d.at = r.at; const plain = d.wz; d.wz = (words, env, at = d.at) => plain(words, env, at);
    assert.equal((await d.ask({ git: ['config', 'wizzed.targetBranch', branch], at: d.at })).exitCode, 0);
  }));
  return { ...made, name: n => `${made.project}-${n}` };
}
const is = (r, exitCode, ...codes) => { assert.deepEqual([r.exitCode, ...r.codes], [exitCode, ...codes], `${r.name}: ${JSON.stringify(r.errors)}`); return r; };

module.exports = { skip, git, realDevices, withProject, is };
