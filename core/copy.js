'use strict';
// A clean copy of one commit: only what is committed, in a folder of its own (R2-03).
// It is a clone that borrows the objects of the project, so nothing is written into the project, and a check that uses Git
// inside the copy cannot change a branch of the project. It has settings of its own, too: what a check writes there is never trusted.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { areRunning } = require('./running.js');
const { git } = require('./git.js');
const { guard } = require('./git-settings.js');

const NAME = /^check-(\d+)-[0-9a-f]+$/;
const folder = () => home('worktrees');
const remove = place => fs.rmSync(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });

// What a wz left behind that was ended by force.
async function removeLeftovers() {
  if (!fs.existsSync(folder())) return;
  const found = [];
  for (const name of fs.readdirSync(folder())) {
    const pid = name.match(NAME)?.[1], place = path.join(folder(), name);
    if (pid) try { found.push({ place, pid: +pid, at: fs.statSync(place).mtimeMs }); } catch { /* Its own wz has just removed it. */ }
  }
  const running = await areRunning(found);
  found.forEach(({ place }, i) => { if (!running[i]) try { remove(place); } catch { /* The next final check tries again. */ } });
}

const inside = (outer, place) => { const way = path.relative(outer, place); return way !== '..' && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way); };

// The search path without folders of the project: a program that lies only there is not part of the commit.
function environment(root, env) {
  const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH');
  if (!key) return env;
  return { ...env, [key]: env[key].split(path.delimiter).filter(p => !path.isAbsolute(p) || !inside(path.resolve(root), path.resolve(p))).join(path.delimiter) };
}

// { root, commit, env, restore, remove }. With `added`, { from, files }, the copy gets these files of another commit on top. They become a
// commit of the copy alone, so that `restore` brings them back too; `commit` names it.
async function cleanCopy(project, commit, signal, added) {
  await removeLeftovers();
  const root = path.join(folder(), `check-${process.pid}-${randomBytes(4).toString('hex')}`);
  const status = async set => (await git(['status', '--porcelain', '-z', '--no-renames', '--untracked-files=no', '--ignore-submodules=dirty'], { cwd: root, set })).stdout.split('\0').filter(Boolean).map(l => l.slice(3));
  try {
    fs.mkdirSync(folder(), { recursive: true });
    // The line ends of the copy are those of the project, also if they are set only there.
    const ends = (await git(['config', '--null', '--get-regexp', '^core\\.(autocrlf|eol)$'], { cwd: project, accept: [0, 1] })).stdout.split('\0').filter(Boolean).map(s => s.replace('\n', '='));
    await git(['clone', '--quiet', '--shared', '--no-checkout', '--template=', '--origin', 'origin',
      ...['core.longpaths=true', 'remote.origin.pushurl=not-from-a-clean-copy', ...ends].flatMap(s => ['-c', s]), '--', project, root], { cwd: folder() });
    await git(['checkout', '--quiet', '--detach', commit], { cwd: root });
    let at = commit;
    if (added) {
      await git(['checkout', '--quiet', added.from, '--pathspec-from-file=-', '--pathspec-file-nul'], { cwd: root, input: added.files.map(f => `:(top,literal)${f}\0`).join('') });
      const { stdout: tree } = await git(['write-tree'], { cwd: root });
      at = (await git(['-c', 'user.name=wz', '-c', 'user.email=wz@localhost', 'commit-tree', tree, '-p', commit, '-m', 'With added files'], { cwd: root })).stdout;
      await git(['update-ref', '--no-deref', 'HEAD', at], { cwd: root });
    }
    const from = new Set(await status()); // Files whose line ends Git would write in another way count as changed from the start.
    return {
      root, commit: at, env: environment(project, process.env),
      // Takes back what a check changed in files of the commit, and names them. New files stay: a later check can need them.
      async restore() {
        const set = await guard(root, null), changed = (await status(set)).filter(f => !from.has(f));
        if (changed.length) await git(['reset', '--quiet', '--hard', at], { cwd: root, set });
        return changed;
      },
      remove: () => remove(root),
    };
  } catch (e) {
    remove(root);
    if (signal?.aborted) throw new WzError(EXIT.notReady, 'STOPPED', 'Stopped before the first check');
    throw e;
  }
}

// An empty folder of its own for files that wz needs only for a moment: { root, remove }
async function scratch() {
  await removeLeftovers();
  const root = path.join(folder(), `check-${process.pid}-${randomBytes(4).toString('hex')}`);
  fs.mkdirSync(root, { recursive: true });
  return { root, remove: () => remove(root) };
}

// Does something at another commit in the same copy, so that what earlier checks installed is still there, and comes back to `commit`.
async function atCommit(root, commit, other, work) {
  const go = async to => git(['checkout', '--quiet', '--force', '--detach', to], { cwd: root, set: await guard(root, null) });
  await go(other);
  try { return await work(); } finally { await go(commit); }
}

module.exports = { cleanCopy, atCommit, scratch };
