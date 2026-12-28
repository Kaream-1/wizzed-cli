'use strict';
// A project of run-project.js whose profile names commands that make a new worktree ready, for the tests of R4-64.
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { runProject } = require('./run-project.js');

const node = (code, more) => ({ run: [process.execPath, '-e', code], cwd: '.', needs: [], timeoutSeconds: 60, ...more });
// Installs a "library", and counts how often.
const INSTALL = `const fs = require('fs'); fs.mkdirSync('lib', { recursive: true }); fs.appendFileSync('lib/count', 'x'); fs.writeFileSync('lib/env', Object.keys(process.env).join())`;
const HAS = [['hash-object', 'lib/count']]; // Ends with 0 only if the file is there.
const project = async (t, prepare, more) => {
  const p = await runProject(t, { ...more, change: x => { if (prepare) x.prepare = prepare; more?.change?.(x); } });
  p.commit({ '.gitignore': 'lib/\n.env\n', ...more?.files }, 'ignored'); p.git('push', '-q', 'origin', 'main');
  // The command of the target branch from now on.
  p.target = commands => { const file = path.join(p.cwd, 'wizzed.json'), x = JSON.parse(fs.readFileSync(file, 'utf8')); p.commit({ 'wizzed.json': JSON.stringify({ ...x, prepare: commands }, null, 2) }); p.git('push', '-q', 'origin', 'main'); };
  p.did = async (action, name) => (await p.entries(name)).filter(e => e.action === action && e.phase === 'result');
  return p;
};
const is = (r, exitCode, code, message = /./) => { assert.deepEqual([r.exitCode, r.errors[0]?.code], [exitCode, code], JSON.stringify(r.errors)); assert.match(r.errors[0].message, message); };
module.exports = { node, INSTALL, HAS, project, is };
