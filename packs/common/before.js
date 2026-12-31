'use strict';
// The state before the change, read through Git: WZ_BASE is the commit where the branch left the target, WZ_COMMIT the one in question.
// Without WZ_COMMIT the files as they lie here count.
const fs = require('fs'), os = require('os'), path = require('path');
const { git } = require('../../core/git.js');
const { guard } = require('../../core/git-settings.js');

const NONE = 'wz did not say where the branch begins (WZ_BASE), so there is nothing to compare with. Run the check through wz check';
const slashes = p => p.replaceAll('\\', '/');

// { base, changed(), textBefore(file), textNow(file), oldCopy() }. All files are named from the folder of the component.
async function before(folder, env = process.env) {
  const base = env.WZ_BASE, commit = env.WZ_COMMIT ?? null;
  if (!base) throw new Error(NONE);
  // The folder itself can be missing here while another commit is judged.
  let there = path.resolve(folder); while (!fs.existsSync(there)) there = path.dirname(there);
  const root = path.resolve((await git(['rev-parse', '--show-toplevel'], { cwd: there })).stdout), set = await guard(root, null);
  const prefix = slashes(path.relative(fs.realpathSync(root), path.join(fs.realpathSync(there), path.relative(there, path.resolve(folder))))), full = file => prefix ? path.posix.join(prefix, file) : file;
  const show = async (at, file) => { const r = await git(['show', `${at}:${full(file)}`], { cwd: root, set, accept: [0, 128] }); return r.exitCode ? null : r.stdout; };
  const list = async words => (await git(words, { cwd: root, set })).stdout.split('\0').filter(Boolean).map(f => prefix ? path.posix.relative(prefix, f) : f);
  const place = ['--', prefix || '.'];
  return {
    base,
    filesBefore: () => list(['ls-tree', '-r', '-z', '--name-only', '--full-tree', base, ...prefix ? place : []]),
    changed: async () => [...await list(['diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', base, ...commit ? [commit] : [], ...place]), ...commit ? [] : await list(['ls-files', '--others', '--exclude-standard', '--full-name', '-z', ...place])],
    textBefore: file => show(base, file),
    textNow: async file => { if (commit) return show(commit, file); try { return fs.readFileSync(path.join(folder, file), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } },
    // The component as it was, in a folder of its own: { folder, remove }. It borrows the objects, so nothing is written into the project.
    async oldCopy() {
      const place = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-before-')), remove = () => fs.rmSync(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      try {
        await git(['clone', '--quiet', '--shared', '--no-checkout', '--template=', '-c', 'core.longpaths=true', '--', root, place], { cwd: os.tmpdir() });
        await git(['checkout', '--quiet', '--detach', base], { cwd: place });
        return { folder: path.join(place, prefix), remove };
      } catch (e) { remove(); throw e; }
    },
  };
}

module.exports = { before };
