'use strict';
// R1-01: wz starts without Node on the computer, has no package dependency, opens no port and leaves no process.
// The same on a Linux computer that has nothing but its system: test/clean-computer.sh.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { isBuiltin } = require('module');
const { spawnSync } = require('child_process');
const { root, windows, tempFolder, environment, wz, layOut, filesIn, cases } = require('./helpers.js');

test('T1-01 the manifest lists no dependency, and the code loads none', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest).filter(k => /dependencies/i.test(k)), []);
  const code = ['core', 'adapters'].flatMap(part => filesIn(path.join(root, part)));
  assert.ok(code.length > 0);
  for (const file of code) {
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /\bimport\s*\(|^\s*import\s/m, file);
    for (const [, name] of text.matchAll(/\brequire\(([^)]*)\)/g)) {
      const literal = name.match(/^'([^']+)'$/);
      assert.ok(literal, `${file}: require(${name}) is not a fixed name`);
      assert.ok(literal[1].startsWith('./') || literal[1].startsWith('../') || isBuiltin(literal[1]), `${file}: ${literal[1]}`);
    }
  }
});

// Programs that run from below this folder. Its name is new, so only ours can be there.
function programsBelow(folder) {
  if (windows) {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', '(Get-CimInstance Win32_Process).ExecutablePath'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const all = r.stdout.split(/\r?\n/).filter(Boolean);
    assert.ok(all.length > 5, 'the list of programs could not be read');
    return all.filter(p => p.toLowerCase().includes(path.basename(folder).toLowerCase()));
  }
  return fs.readdirSync('/proc').filter(n => /^\d+$/.test(n))
    .map(n => { try { return fs.readlinkSync(`/proc/${n}/exe`); } catch { return ''; } }).filter(p => p.startsWith(folder));
}

test('T1-01 wz starts from a clean user profile without Node and leaves nothing running', t => {
  const home = tempFolder(t, 'wz-clean-'), { start, app } = layOut(home);
  let system;
  if (windows) system = path.join(process.env.SystemRoot, 'System32');
  else {
    // Only the one program that the start file uses, so that a Node of the system is out of reach.
    system = path.join(home, 'system'); fs.mkdirSync(system);
    const place = spawnSync('/bin/sh', ['-c', 'command -v dirname'], { encoding: 'utf8' }).stdout.trim();
    fs.symlinkSync(place, path.join(system, 'dirname'));
  }
  const env = environment(home);
  for (const name of Object.keys(env)) if (name.toUpperCase() === 'PATH') delete env[name];
  env.PATH = system;
  const run = line => windows
    ? spawnSync(process.env.ComSpec, ['/d', '/s', '/c', `"${line}"`], { cwd: home, env, encoding: 'utf8', windowsVerbatimArguments: true })
    : spawnSync('/bin/sh', ['-c', line], { cwd: home, env, encoding: 'utf8' });

  assert.notEqual(run('node --version').status, 0, 'this test needs a place without Node');
  const good = run(`"${start}" --version --json`);
  assert.equal(good.status, 0, good.stderr);
  assert.equal(path.dirname(fs.realpathSync.native(JSON.parse(good.stdout).data.runtime.path)), path.join(app, 'runtime'));
  assert.equal(run(`"${start}" no-such-command`).status, 2, 'the start file must pass the exit code on');
  assert.deepEqual(programsBelow(home), []);
});

test('T1-01 no command opens a port', t => {
  const before = ['--require', path.join(__dirname, 'no-port.js')];
  // The guard itself must work.
  const planted = spawnSync(process.execPath, [...before, '-e', 'require("http").createServer().listen(0)'], { env: environment(tempFolder(t)) });
  assert.equal(planted.status, 99);
  for (const [name, { success, failure }] of Object.entries(cases())) {
    for (const one of [success, failure]) {
      const cwd = tempFolder(t), home = tempFolder(t), extra = one.prepare?.({ cwd, home, t }) ?? {};
      const r = wz(one.words, { cwd, home, ...extra, before: [...before, ...(extra.before ?? [])] });
      assert.equal(r.exitCode, one.exitCode ?? 0, `${name}: ${r.stderr}`);
    }
  }
});
