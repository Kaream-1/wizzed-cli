'use strict';
// Starts an engine that wz has checked and handed over in the variable WZ_ENGINES.
const { spawn } = require('child_process');

const LIMIT = 300_000;

// { status, stdout, stderr }
function engine(id, words, { input = '', accept = [0], cwd, env = {}, limit = LIMIT, whole = false } = {}) {
  const own = JSON.parse(process.env.WZ_ENGINES ?? '{}')[id];
  if (!own) throw new Error(`wz did not hand over the engine "${id}"`);
  return new Promise((resolve, reject) => {
    const [program, ...fixed] = own.words, child = spawn(program, [...fixed, ...words], { env: { ...own.env, ...env }, cwd, windowsHide: true, timeout: limit }), out = [], err = [];
    child.on('error', reject);
    child.stdout.on('data', d => out.push(d)); child.stderr.on('data', d => err.push(d));
    // "exit", not "close": the browser goes on after the program that started it, and may hold its output open. `whole` waits for a long answer.
    child.on(whole ? 'close' : 'exit', status => setImmediate(() => {
      const stdout = Buffer.concat(out).toString('utf8'), stderr = Buffer.concat(err).toString('utf8');
      if (accept.includes(status)) resolve({ status, stdout, stderr }); else reject(new Error(`${id} ${words[0]} ended with ${status}: ${(stderr || stdout).trim().slice(0, 500)}`));
    }));
    child.stdin.on('error', () => {}); child.stdin.end(input);
  });
}

module.exports = { engine };
