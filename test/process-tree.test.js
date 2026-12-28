'use strict';
// Spec 01, section 8: a check leaves no program behind, however it ends.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { tempFolder } = require('./helpers.js');
const { controller } = require('../core/process-tree.js');

const alive = id => { try { process.kill(id, 0); return true; } catch { return false; } };
const until = async (what, limit = 10_000) => { for (const end = Date.now() + limit; Date.now() < end;) { if (what()) return true; await new Promise(r => setTimeout(r, 20)); } return false; };

// Starts a program that starts another one, which ends, and leaves a third one that has no living starter any more.
// Each writes its number into the folder. The first then does what `rest` says.
const source = (folder, rest) => `
const { spawn } = require('child_process'), fs = require('fs');
const own = role => fs.writeFileSync(${JSON.stringify(folder.replaceAll('\\', '/') + '/')} + role, String(process.pid));
const role = process.argv[1] ?? 'first';
const next = name => spawn(process.execPath, ['-e', process.env.WZ_TEST_SOURCE, name], { detached: true, stdio: 'ignore' }).unref();
own(role);
if (role === 'first') { next('second'); next('child'); const wait = setInterval(() => { if (['third', 'child'].every(n => fs.existsSync(${JSON.stringify(folder.replaceAll('\\', '/') + '/')} + n))) { clearInterval(wait); ${rest} } }, 20); }
if (role === 'second') next('third');
if (role === 'third' || role === 'child') setTimeout(() => {}, 120000);
`;
const numbers = folder => ['first', 'second', 'third', 'child'].map(n => +fs.readFileSync(path.join(folder, n), 'utf8'));

async function tryOut(t, rest, options = {}) {
  const folder = tempFolder(t), log = path.join(folder, 'log'), control = await controller();
  t.after(() => control.close());
  assert.deepEqual(control.warnings, [], 'this computer can hold a tree');
  const js = source(folder, rest);
  const r = await control.run([process.execPath, '-e', js], { cwd: folder, log, seconds: 60, ...options, env: { ...process.env, WZ_TEST_SOURCE: js }, ...(options.signal && { signal: options.signal(folder) }) });
  assert.deepEqual(control.warnings, []);
  for (const id of numbers(folder)) assert.ok(await until(() => !alive(id), 2000), `${id} still runs`);
  return { r, control, log };
}

test('programs: nothing stays behind after a normal end, also not a program whose starter is gone', async t => {
  const { r, control, log } = await tryOut(t, 'console.log("out"); console.error("err"); process.exit(3);');
  assert.deepEqual([r.ended, r.exitCode], ['normal', 3]);
  assert.equal(fs.readFileSync(log, 'utf8'), 'out\nerr\n');
  const again = await control.run([process.execPath, '-e', ''], { cwd: path.dirname(log), log, seconds: 60 });
  assert.deepEqual([again.ended, again.exitCode], ['normal', 0], 'the next program runs as usual');
});

test('programs: nothing stays behind after the time limit', async t => {
  const { r } = await tryOut(t, 'setInterval(() => {}, 1000);', { seconds: 6 });
  assert.deepEqual([r.ended, r.exitCode], ['timeout', null]);
  assert.ok(r.durationMs >= 5900 && r.durationMs < 20_000, `${r.durationMs} ms`);
});

test('programs: nothing stays behind after a person stops it', async t => {
  const signal = folder => { const a = new AbortController(); until(() => fs.existsSync(path.join(folder, 'third')) && fs.existsSync(path.join(folder, 'child'))).then(() => a.abort()); return a.signal; };
  const { r } = await tryOut(t, 'setInterval(() => {}, 1000);', { signal });
  assert.deepEqual([r.ended, r.exitCode], ['stopped', null]);
});

test('programs: a file becomes the input, and the error output can have a file of its own', async t => {
  const cwd = tempFolder(t), control = await controller(), [input, log, errors] = ['input', 'log', 'errors'].map(n => path.join(cwd, n)), text = 'größer "a" & b %PATH%\n'.repeat(20_000);
  t.after(() => control.close());
  fs.writeFileSync(input, text);
  const js = 'process.stdin.pipe(process.stdout); console.error("err")', r = await control.run([process.execPath, '-e', js], { cwd, input, log, errors, seconds: 60 });
  assert.deepEqual([r.ended, r.exitCode], ['normal', 0]);
  assert.equal(fs.readFileSync(log, 'utf8'), text);
  assert.equal(fs.readFileSync(errors, 'utf8'), 'err\n');
  fs.rmSync(input); // Nothing holds it any more.
});

test('programs: a program that cannot be started is an error with a name', async t => {
  const cwd = tempFolder(t), control = await controller();
  t.after(() => control.close());
  await assert.rejects(control.run(['no-such-program'], { cwd, log: path.join(cwd, 'log'), seconds: 5 }), { code: 'COMMAND_NOT_FOUND' });
  await assert.rejects(control.run([process.execPath], { cwd: path.join(cwd, 'gone'), log: path.join(cwd, 'log'), seconds: 5 }), { code: 'CANNOT_START' });
});

// Windows puts wz into one more job with each helper, and after about a hundred no program below it could start another one.
test('programs: after 150 controllers in one process, a program can still start another one, and nothing stays behind', async t => {
  const cwd = tempFolder(t), log = path.join(cwd, 'log');
  for (let n = 0; n < 150; n++) await (await controller()).close();
  const control = await controller(), js = 'process.exit(require("child_process").spawnSync(process.execPath, ["-e", "process.exit(7)"]).status)';
  t.after(() => control.close());
  assert.deepEqual([await control.run([process.execPath, '-e', js], { cwd, log, seconds: 60 }), control.warnings].map(x => x.exitCode ?? x), [7, []]);
});

test('programs: a controller leaves alone what ran before it began, and what was started after the last one was closed', async t => {
  const cwd = tempFolder(t), log = path.join(cwd, 'log'), wait = ['-e', 'setTimeout(() => {}, 60000)'], start = () => spawn(process.execPath, wait, { stdio: 'ignore', windowsHide: true });
  await (await controller()).close();
  const before = start(), control = await controller();
  t.after(() => before.kill());
  await control.run([process.execPath, '-e', ''], { cwd, log, seconds: 60 });
  await control.close();
  const after = start();
  t.after(() => after.kill());
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual([before, after].map(p => alive(p.pid)), [true, true]);
});
