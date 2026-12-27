'use strict';
// Checkpoints (Spec 02, section 3.10): what is not committed yet is saved as a commit under refs/wizzed/, with an index of its own, so that no
// branch, no index and no file changes. A checkpoint proves nothing and is never pushed: core/branch.js pushes only one branch by its name.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { home } = require('./config.js');
const { git } = require('./git.js');
const { guard, addAll } = require('./git-settings.js');
const { session: { keepCheckpointDays: KEEP } } = require('../schema/defaults.json');
const { decisions } = require('./approval.js');
const journal = require('./journal.js');

const ROOT = 'refs/wizzed/checkpoint', DAY = 24 * 60 * 60 * 1000;
const refOf = ({ project, package: name, claimId }) => `${ROOT}/${project}/${name}/${claimId}`;

// The tree of everything that lies in a worktree now, without ignored files: { tree, whole }. It writes only objects, which nothing names.
// `settings`, here and below: how Git was set before the session, for `guard` in core/git-settings.js.
// `whole` is false if a file could not be read, for example because a program holds it.
async function treeOf(place, settings) {
  const set = await guard(place, settings), { stdout } = await git(['rev-parse', '--path-format=absolute', '--git-path', 'index'], { cwd: place }), index = home('state', 'runs', `${randomBytes(8).toString('hex')}.index`);
  fs.mkdirSync(path.dirname(index), { recursive: true });
  try {
    // With what Git already knows about each file, only changed ones are read. Its time must stay: Git compares the times of files with it.
    try { const { mtimeMs } = fs.statSync(stdout); fs.copyFileSync(stdout, index); fs.utimesSync(index, Math.floor(mtimeMs / 1000), Math.floor(mtimeMs / 1000)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const whole = await addAll(place, { set, index, lenient: true });
    return { tree: (await git(['write-tree'], { cwd: place, index, set })).stdout, whole }; // It reads files again that are as new as the index.
  } finally { for (const file of [index, `${index}.lock`]) fs.rmSync(file, { force: true, maxRetries: 10, retryDelay: 100 }); }
}

// The newest checkpoint of a holding: { commit, tree, at, parent } or null. `parent`: the commit on which its files lie.
async function newest(root, holding) {
  const { stdout } = await git(['for-each-ref', '--format=%(objectname) %(tree) %(committerdate:iso-strict) %(parent)', refOf(holding)], { cwd: root });
  if (!stdout) return null;
  const [commit, tree, at, parent] = stdout.split(' ');
  return { commit, tree, at, parent };
}

// Saves what lies in the worktree of a claim: { tree, commit, whole }. `commit` is null if nothing is new since the last one or, without one, since HEAD.
// The one before stays reachable as the second parent, so nothing that was once saved is lost by the next.
async function save({ root, claim, place, settings }) {
  const [{ stdout: head }, last, { tree, whole }] = await Promise.all([git(['rev-parse', 'HEAD', 'HEAD^{tree}'], { cwd: place }), newest(root, claim), treeOf(place, settings)]);
  const [parent, committed] = head.split('\n');
  if (tree === (last?.tree ?? committed)) return { tree, commit: null, whole };
  const { stdout: commit } = await git(['-c', 'user.name=wz', '-c', 'user.email=wz@localhost', 'commit-tree', tree, '-p', parent, ...(last ? ['-p', last.commit] : []), '-m', `Checkpoint of ${claim.package}. It proves nothing`], { cwd: root });
  await journal.around({ project: claim.project, claim }, { action: 'checkpoint', key: `checkpoint@${commit}`, commit: parent }, async () => {
    await git(['update-ref', '--no-deref', refOf(claim), commit], { cwd: root });
    return { entry: { checkpoint: commit, whole } };
  });
  return { tree, commit, whole };
}

// What the last holding saved and its worktree does not show: null, or { commit, at, restore }. `restore`: the worktree is gone, so nothing else holds
// these files, and they fit to `head`. If the worktree has other files, two states of one file are a question, and nobody decides it here.
async function offered(root, holding, place, head, settings) {
  const last = await newest(root, holding);
  if (!last) return null;
  const now = place ? (await treeOf(place, settings)).tree : (await git(['rev-parse', `${head}^{tree}`], { cwd: root })).stdout;
  return now === last.tree ? null : { commit: last.commit, at: last.at, restore: !place && last.parent === head };
}

// Puts the files of a checkpoint into a new worktree, as files that are not committed.
async function restore(place, { commit }, settings) {
  const set = await guard(place, settings);
  await git(['read-tree', '--reset', '-u', commit], { cwd: place, set });
  await git(['reset', '--quiet'], { cwd: place, set });
}

// Removes the checkpoints of packages that were decided long enough ago: the owner accepted or rejected them, or merged them.
async function removeOld({ root, profile: { project }, target }, state, now = Date.now()) {
  const { stdout } = await git(['for-each-ref', '--format=%(refname) %(committerdate:unix)', `${ROOT}/${project}/`], { cwd: root }), old = time => now - time > KEEP * DAY;
  const refs = stdout.split('\n').filter(Boolean).map(l => l.split(' ')).filter(([, at]) => old(at * 1000)).map(([ref]) => ({ ref, name: ref.slice(`${ROOT}/${project}/`.length).split('/')[0] }));
  if (!refs.length) return [];
  const records = await decisions(project), removed = [];
  for (const name of new Set(refs.map(r => r.name))) {
    const p = state.packages.get(name), last = records.findLast(r => r.package === name && r.type === 'change'), end = p?.last?.release?.commit;
    if (p?.living) continue;
    let at = last && last.decision !== 'return' ? Date.parse(last.at) : null;
    if (at === null && end && p.at.ref === target.branch) {
      const { exitCode, stdout: merges } = await git(['log', '--first-parent', '--ancestry-path', '--reverse', '--format=%ct', `${end}..${target.commit}`, '--'], { cwd: root, accept: [0, 128] });
      if (!exitCode && merges) at = merges.split('\n')[0] * 1000;
    }
    if (at !== null && old(at)) removed.push(...refs.filter(r => r.name === name).map(r => r.ref));
  }
  if (removed.length) await journal.around({ project }, { action: 'checkpoint', key: 'removed', commit: null }, async () => {
    await git(['update-ref', '--stdin'], { cwd: root, input: removed.map(ref => `delete ${ref}\n`).join('') });
    return { entry: { removed } };
  });
  return removed;
}

module.exports = { refOf, treeOf, newest, save, offered, restore, removeOld };
