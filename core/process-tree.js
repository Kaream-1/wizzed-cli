'use strict';
// Runs a program of the project under control: with a time limit, and without leaving anything behind that it started
// (Spec 01, section 8). Only one program at a time.
const fs = require('fs'), path = require('path'), readline = require('readline');
const { spawn } = require('child_process');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { start } = require('./process.js');

const HOLDER_LIMIT = 30_000;
const notHeld = why => ({ code: 'TREE_NOT_HELD', message: `wz could not make sure that no program of a check stayed behind: ${why}`, hint: 'Look for programs of this project that still run' });

// Windows: a helper of the system's own shell holds everything that comes out of wz (process-tree.ps1).
async function windowsHolder() {
  const shell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const helper = spawn(shell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'process-tree.ps1'), String(process.pid)],
    // Not in the folder of the project: without a usual user profile this shell writes its cache where it was started.
    { cwd: path.dirname(shell), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  const ended = new Promise(resolve => helper.on('error', resolve).on('exit', resolve));
  helper.stdin.on('error', () => {}); // The helper has ended: the next answer is then missing, and that is reported.
  const lines = readline.createInterface({ input: helper.stdout })[Symbol.asyncIterator]();
  const answer = () => Promise.race([lines.next().then(l => l.value ?? 'its helper ended'), ended.then(() => 'its helper ended'), new Promise(r => setTimeout(r, HOLDER_LIMIT, 'its helper gave no answer').unref())]);
  const first = await answer(), held = first === 'ready';
  if (!held) helper.kill();
  return {
    fault: held ? null : first,
    // null, or why programs may have stayed.
    async stop(child) {
      if (held) { helper.stdin.write('stop\n'); const said = await answer(); return said === 'stopped' ? null : said; }
      // Without the helper at least what still hangs together is stopped.
      if (child.exitCode === null) await new Promise(r => spawn('taskkill.exe', ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore', windowsHide: true }).on('error', r).on('exit', r));
      return first;
    },
    async close() { helper.stdin.end(); await ended; },
  };
}

// Elsewhere: each program gets its own group, and a mark in its environment that everything it starts inherits.
function groupHolder() {
  const mark = `WZ_RUN_${randomBytes(8).toString('hex')}`, table = '/proc';
  const marked = () => fs.readdirSync(table).filter(n => {
    try { return /^\d+$/.test(n) && fs.readFileSync(path.join(table, n, 'environ'), 'latin1').split('\0').includes(`${mark}=1`); } catch { return false; }
  });
  const kill = id => { try { process.kill(id, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') throw e; } };
  return {
    fault: null, env: { [mark]: '1' }, options: { detached: true },
    async stop(child) {
      kill(-child.pid);
      if (!fs.existsSync(table)) return null;
      for (let round = 0; round < 100; round++) {
        const left = marked();
        if (!left.length) return null;
        left.forEach(id => kill(+id));
        await new Promise(r => setTimeout(r, 10));
      }
      return `left ${marked().join(', ')}`;
    },
    async close() {},
  };
}

// { run, close, warnings }. close() must be called at the end.
async function controller() {
  const holder = process.platform === 'win32' ? await windowsHolder() : groupHolder(), warnings = holder.fault ? [notHeld(holder.fault)] : [];

  // Runs the words, writes all output to the file `log`, and stops every program they started, whatever the end was.
  // With `errors` the error output goes into a second file. `input` is a file that the program reads as its standard input.
  // `settle` is awaited before everything is stopped: on Windows that also ends programs that wz itself runs beside this one.
  // ended: 'normal', 'timeout' or 'stopped' (by `signal`). exitCode is null if the program did not end by itself.
  async function run(words, { cwd, env = process.env, input, log, errors = log, seconds, signal, settle }) {
    const given = input === undefined ? 'ignore' : fs.openSync(input, 'r'), output = fs.openSync(log, 'a'), other = errors === log ? output : fs.openSync(errors, 'a'), began = performance.now();
    try {
      if (signal?.aborted) return { ended: 'stopped', exitCode: null, durationMs: 0 };
      const child = start(words, { cwd, env: { ...env, ...holder.env }, ...holder.options, stdio: [given, output, other] });
      const exit = new Promise((resolve, reject) => {
        child.on('exit', code => resolve({ ended: 'normal', exitCode: code }));
        child.on('error', e => reject(new WzError(EXIT.outside, 'CANNOT_START', `"${words[0]}" could not be started in ${cwd}: ${e.message}`)));
      });
      let timer, abort;
      const cut = new Promise(resolve => {
        timer = setTimeout(resolve, seconds * 1000, { ended: 'timeout', exitCode: null });
        abort = () => resolve({ ended: 'stopped', exitCode: null });
        signal?.addEventListener('abort', abort);
      });
      try {
        const end = await Promise.race([exit, cut]), durationMs = Math.round(performance.now() - began);
        await settle?.();
        const fault = await holder.stop(child);
        if (fault && !warnings.length) warnings.push(notHeld(fault));
        return { ...end, durationMs };
      } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
    } finally { fs.closeSync(output); if (other !== output) fs.closeSync(other); if (input !== undefined) fs.closeSync(given); }
  }
  return { run, close: () => holder.close(), warnings };
}

module.exports = { controller };
