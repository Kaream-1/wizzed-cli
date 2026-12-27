'use strict';
// Spec 01, section 4.4: commands are word lists and never shell text.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { windows, tempFolder } = require('./helpers.js');
const { locate, capture } = require('../core/process.js');

const HARMLESS = ['plain', 'two words', '', 'tail\\', 'two words\\', 'a\\\\b', '(x)', 'a=b', 'a,b;c', "it's", '$HOME', '`x`', '*', '~', '-x', '/s', 'Größe 測試', '#1', '@a', '[b]{c}', '\ttab'];
const RISKY = ['"', 'a"b', '%PATH%', 'a!b', 'a&b', 'a|b', 'a<b', 'a>b', 'a^b'];
const LINES = ['a\nb', 'a\rb'];

// A folder with a program "show" that prints its words, in the form that is usual on the system.
function showFolder(t) {
  const folder = path.join(tempFolder(t), 'with space ü'); fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'show.js'), 'console.log(JSON.stringify(process.argv.slice(2)))');
  if (windows) fs.writeFileSync(path.join(folder, 'show.cmd'), `@"${process.execPath}" "%~dp0show.js" %*\r\n`);
  fs.writeFileSync(path.join(folder, 'show'), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/show.js" "$@"\n`, { mode: 0o755 });
  return folder;
}
const withPath = (...folders) => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.toUpperCase() === 'PATH') delete env[k];
  return { ...env, [windows ? 'Path' : 'PATH']: [...folders, path.dirname(process.execPath), ...(windows ? [] : ['/usr/bin', '/bin'])].join(path.delimiter) };
};
const code = async f => { try { await f(); } catch (e) { return e.code; } };

test('commands: every word arrives unchanged at a program', async t => {
  const folder = showFolder(t), words = [...HARMLESS, ...RISKY, ...LINES];
  const r = await capture([process.execPath, path.join(folder, 'show.js'), ...words], { cwd: folder });
  assert.deepEqual(JSON.parse(r.stdout), words);
});

test('commands: every permitted word arrives unchanged at a script found on the path', async t => {
  const folder = showFolder(t), words = windows ? HARMLESS : [...HARMLESS, ...RISKY, ...LINES];
  const r = await capture(['show', ...words], { cwd: path.dirname(folder), env: withPath(folder) });
  assert.equal(r.exitCode, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), words);
});

test('commands: a risky word for a .cmd file is refused before anything starts', { skip: !windows && 'only Windows has .cmd files' }, t => {
  const folder = showFolder(t), options = { cwd: folder, env: withPath(folder) };
  for (const word of [...RISKY, ...LINES]) {
    assert.throws(() => locate(['show', word], options), { code: 'UNSAFE_WORD', exitCode: 2 }, word);
  }
});

test('commands: exit code, both outputs and a time limit', async t => {
  const cwd = tempFolder(t), run = (js, o) => capture([process.execPath, '-e', js], { cwd, ...o });
  const r = await run('console.log("ü".repeat(70000)); console.error("no"); process.exitCode = 3');
  assert.equal(r.exitCode, 3); assert.equal(r.stdout, 'ü'.repeat(70000) + '\n'); assert.equal(r.stderr, 'no\n');
  const late = await run('setTimeout(() => {}, 20000)', { timeout: 300 });
  assert.equal(late.exitCode, null); assert.ok(late.signal);
  assert.equal((await run('process.stdin.on("end", () => console.log("closed")).resume()')).stdout, 'closed\n');
});

test('commands: only the search path and a named folder count, never the present folder', async t => {
  const folder = showFolder(t), empty = tempFolder(t);
  const name = windows ? 'show.cmd' : 'show';
  assert.equal(await code(() => locate(['show'], { cwd: folder, env: withPath(empty) })), 'COMMAND_NOT_FOUND');
  // Relative entries of the search path mean the folder wz was started in, so the test has to be there.
  const before = process.cwd(); process.chdir(folder);
  try { assert.equal(await code(() => locate(['show'], { cwd: folder, env: withPath('', '.') })), 'COMMAND_NOT_FOUND'); } finally { process.chdir(before); }
  assert.equal(await code(() => locate(['./gone'], { cwd: folder, env: withPath(folder) })), 'COMMAND_NOT_FOUND');
  assert.equal(await code(() => locate(['show.js'], { cwd: empty, env: withPath(folder) })), 'COMMAND_NOT_FOUND');
  const r = await capture(['./' + name, 'x'], { cwd: folder, env: withPath(empty) });
  assert.deepEqual(JSON.parse(r.stdout), ['x']);
  // A folder with the name of the program does not hide the program behind it.
  fs.mkdirSync(path.join(empty, name));
  assert.equal((await capture(['show'], { cwd: empty, env: withPath(empty, folder) })).exitCode, 0);
});

test('commands: a folder that does not exist is named', async t => {
  await assert.rejects(capture([process.execPath, '-e', ''], { cwd: path.join(tempFolder(t), 'gone') }), { code: 'CANNOT_START', exitCode: 5 });
});

if (windows) test('commands: Git is started itself and not through its starter, if both are there', async t => {
  const at = tempFolder(t), starter = path.join(at, 'cmd', 'git.exe'), itself = path.join(at, 'mingw64', 'bin', 'git.exe'), other = path.join(at, 'cmd', 'show.exe');
  for (const file of [starter, itself, other]) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); }
  const found = word => locate([word], { cwd: at, env: withPath(path.dirname(starter)) }).file.toLowerCase();
  assert.equal(found('git'), itself.toLowerCase()); assert.equal(found('show'), other.toLowerCase());
  assert.equal(found(starter), starter.toLowerCase(), 'a file that is named is the one that starts');
  fs.rmSync(itself); assert.equal(found('git'), starter.toLowerCase(), 'an installation that looks different still works');
  assert.match((await capture(['git', '--version'], { cwd: at })).stdout, /^git version \d/);
});
