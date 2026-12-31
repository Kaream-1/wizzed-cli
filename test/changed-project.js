'use strict';
// The sample application as a project with a first commit, and a change on top: for the packs that compare two versions. `laid(t, pack, given)`
// gives look(ids, check, { before, now }): the check of the pack on a commit with these planted changes. { code, text }
const { spawn } = require('child_process');
const path = require('path');
const { root, tempFolder, git } = require('./helpers.js');
const { FAULTS, HARMLESS, sample, plant } = require('./sample-app/faults.js');

// `before(folder)` and `now(folder)` change files ahead of the first and of the second commit. { cwd, base, commit }
function changed(t, ids, { before = () => {}, now = () => {} } = {}) {
  const project = tempFolder(t), cwd = path.join(project, 'shelf'), save = () => { git(project, 'add', '-A'); git(project, 'commit', '-q', '--allow-empty', '-m', 'state'); return git(project, 'rev-parse', 'HEAD'); };
  git(project, 'init', '-q', '-b', 'main'); git(project, 'config', 'user.name', 'test'); git(project, 'config', 'user.email', 'test@example.invalid');
  sample(cwd); before(cwd);
  const base = save();
  plant(cwd, ids); now(cwd);
  return { cwd, base, commit: save() };
}

const run = (pack, words, { cwd, env = {} }) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [path.join(root, 'packs', pack, 'check.js'), ...words], { cwd, env: { ...process.env, ...env }, windowsHide: true }), out = [];
  for (const s of [child.stdout, child.stderr]) s.on('data', d => out.push(d));
  child.on('error', reject).on('close', code => resolve({ code, text: Buffer.concat(out).toString('utf8') }));
});

const looks = (t, pack, given = {}) => (ids, check, more) => { const p = changed(t, ids, more); return run(pack, [check], { cwd: p.cwd, env: { ...given, WZ_BASE: p.base } }); };
const planted = (requirement, check, from = FAULTS) => from.filter(f => f.requirement === requirement && (!check || f.check === check));

module.exports = { changed, run, looks, planted, HARMLESS };
