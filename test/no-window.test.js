'use strict';
// On Windows the browser works without a window on the screen (engines/without-window.js), with the real engine.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path'), { spawn, execFile } = require('child_process');
const { windows, tempFolder } = require('./helpers.js');
const { real } = require('./real-engines.js');
const engines = require('../core/engines.js');

const pause = ms => new Promise(r => setTimeout(r, ms)), WAIT = 60_000, CONSOLES = ['ConsoleWindowClass', 'PseudoConsoleWindow', 'CASCADIA_HOSTING_WINDOW_CLASS'];

const shell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

// The windows that appear while work() runs: [{ program, kind }]
async function seen(folder, work) {
  const out = path.join(folder, `seen-${process.hrtime.bigint()}`);
  const watch = spawn(shell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'windows-seen.ps1'), '-Out', out], { cwd: path.dirname(shell), stdio: 'ignore', windowsHide: true }), ended = new Promise(r => watch.on('exit', r));
  for (const until = Date.now() + WAIT; !fs.existsSync(out);) { assert.ok(Date.now() < until && watch.exitCode === null, 'the list of windows did not start'); await pause(100); }
  try { await work(); } finally { fs.writeFileSync(`${out}.stop`, ''); await ended; }
  return fs.readFileSync(out, 'utf8').split('\n').slice(1).filter(Boolean).map(l => l.split('|')).map(([program, kind]) => ({ program, kind }));
}

test('T2-38: the browser opens no window on Windows', { skip: real.skip || (!windows && 'only for Windows') }, async t => {
  const home = tempFolder(t), before = process.env.USERPROFILE, place = path.join(home, '.wizzed', 'engines', 'browser');
  real.install(home, 'browser');
  let given;
  process.env.USERPROFILE = home;
  try { given = await engines.command(['wz:browser'], process.env); } finally { process.env.USERPROFILE = before; }
  const visit = async (session, [program, ...fixed]) => {
    const run = words => new Promise((done, fail) => execFile(program, [...fixed, '--session', session, ...words], { env: given.env, timeout: 90_000, windowsHide: true }, (e, said) => e ? fail(e) : done(said)));
    try { await run(['open', 'data:text/html,<title>Trial</title><p>Hello']); assert.match(await run(['get', 'text', 'body']), /Hello/); await pause(1000); } finally { await run(['close']).catch(() => {}); }
  };
  // A console belongs to its program or to the terminal of Windows. A person may open a terminal meanwhile, so there only the program counts.
  const own = found => found.filter(w => w.program.startsWith(place) || (process.env.CI && CONSOLES.includes(w.kind)));
  // Several at once, as the checks of one project come.
  assert.deepEqual(own(await seen(home, () => Promise.all(['one', 'two', 'three'].map(s => visit(s, given.words))))), []);

  // Proof that the list would show it: started directly, the browser does open one. Not on the computer of a person.
  if (process.env.CI) {
    const all = await seen(home, () => visit('direct', given.words.slice(2)));
    assert.notDeepEqual(own(all), [], `the list of windows has only ${JSON.stringify(all)}`);
  }
});
