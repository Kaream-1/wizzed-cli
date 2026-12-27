'use strict';
// Questions to Git. Names of files must be read with -z, or Git writes non-English letters as numbers.
const { EXIT, WzError } = require('./envelope.js');
const { capture } = require('./process.js');

// Set while Git runs a hook. They would lead to another repository than the folder does, also from inside a clean copy.
const PLACES = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_PREFIX', 'GIT_NAMESPACE'];
const PART = 64 * 1024 * 1024;
const withoutPlaces = env => Object.fromEntries(Object.entries(env).filter(([name]) => !PLACES.includes(name)));

// What could start a program that a session wrote into the project, and what wz never needs: hooks, a file monitor, the way into submodules, a look at
// the signature of each commit, the housekeeping after a commit or a fetch, and a program that names what other stores hold.
const EVENTS = ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit', 'pre-merge-commit', 'post-merge', 'pre-rebase', 'post-rewrite', 'post-checkout', 'post-index-change', 'reference-transaction', 'pre-push', 'pre-auto-gc'];
const NEVER = {
  'core.hooksPath': '/dev/null', 'core.fsmonitor': 'false', 'submodule.recurse': 'false', 'log.showSignature': 'false', 'maintenance.auto': 'false', 'gc.auto': '0', 'core.alternateRefsCommand': '',
  ...Object.fromEntries(EVENTS.map(e => [`hook.${e}.enabled`, 'false'])), // Hooks that stand in the settings, since Git 2.55.
};
// Git 2.54 runs hooks from the settings, too, but has no switch for an event. There each one is switched off by its name, before a call that could run one.
const QUIET = ['cat-file', 'check-ref-format', 'config', 'diff', 'diff-tree', 'for-each-ref', 'log', 'ls-files', 'ls-remote', 'ls-tree', 'merge-base', 'remote', 'rev-list', 'rev-parse', 'status', 'symbolic-ref'];
let version;
async function hooksByName([command], cwd, env) {
  if (QUIET.includes(command)) return {};
  version ??= capture(['git', '--version'], { cwd }).then(r => r.stdout);
  if (!/ 2\.54\./.test(await version)) return {};
  const { stdout } = await capture(['git', 'config', '--null', '--name-only', '--get-regexp', '^hook\\..'], { cwd, env });
  return Object.fromEntries(stdout.split('\0').filter(n => n.lastIndexOf('.') > 'hook.'.length).map(n => [`${n.slice(0, n.lastIndexOf('.'))}.enabled`, 'false']));
}
// Settings for one call, { name: value }. With "-c" a name that holds "=" would be cut in the wrong place.
function settingsFor(env, set) {
  const first = +env.GIT_CONFIG_COUNT || 0, all = Object.entries(set);
  return all.length ? { GIT_CONFIG_COUNT: String(first + all.length), ...Object.fromEntries(all.flatMap(([name, value], i) => [[`GIT_CONFIG_KEY_${first + i}`, name], [`GIT_CONFIG_VALUE_${first + i}`, value]])) } : {};
}

// What lies in a commit never changes, so a question that names a whole commit number is asked once in each folder. Only answers are kept:
// a commit that is missing can still arrive. Everything that can change, such as a branch, is asked every time.
const MOST = 200, LONGEST = 1024 * 1024, kept = new Map();
function isFixed([command, ...rest], { binary, input, index, set }) {
  if (binary || index || set || input !== undefined || !(command === 'ls-tree' || (command === 'cat-file' && rest.shift() === 'blob'))) return false;
  return /^([0-9a-f]{40}|[0-9a-f]{64})(:|$)/.test(rest.find(w => !w.startsWith('-')));
}

// Runs Git and returns its output. An exit code that is not in `accept` is an outside failure. `index`: a file that takes the place of the index.
// `set`: settings for this call. One that reads or writes the files of a worktree needs those of `guard` in core/git-settings.js.
async function git(words, options) {
  const key = isFixed(words, options) && JSON.stringify([options.cwd, words]);
  if (key && kept.has(key)) return { exitCode: 0, stdout: kept.get(key) };
  const r = await run(words, options);
  if (key && r.exitCode === 0 && r.stdout.length <= LONGEST) { if (kept.size === MOST) kept.delete(kept.keys().next().value); kept.set(key, r.stdout); }
  return r;
}

async function run(words, { cwd, accept = [0], input, binary, index, set = {} }) {
  const own = { ...withoutPlaces(process.env), GIT_OPTIONAL_LOCKS: '0' }, all = { ...NEVER, ...await hooksByName(words, cwd, own), ...set }; // Only asking must change nothing.
  const r = await capture(['git', ...words], { cwd, input, binary, env: { ...own, ...settingsFor(process.env, all), ...(index && { GIT_INDEX_FILE: index }) } });
  if (!accept.includes(r.exitCode)) throw new WzError(EXIT.outside, 'GIT', `git ${words.find((w, i) => w !== '-c' && words[i - 1] !== '-c')} failed: ${r.stderr.trim() || `it said nothing, exit code ${r.exitCode ?? r.signal}`}`);
  return { exitCode: r.exitCode, stdout: binary ? r.stdout : r.stdout.replace(/\n$/, '') };
}

async function repositoryRoot(cwd) {
  const r = await git(['rev-parse', '--show-toplevel'], { cwd, accept: [0, 128] });
  if (r.exitCode) throw new WzError(EXIT.wrongUse, 'NO_REPOSITORY', 'This folder is not inside a Git worktree');
  return r.stdout;
}

async function presentBranch(cwd) {
  const r = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], { cwd, accept: [0, 1] });
  if (r.exitCode) throw new WzError(EXIT.wrongUse, 'NO_BRANCH', 'No branch is checked out here', 'git switch <branch>');
  return r.stdout;
}

// The target branch as Git knows it: { branch, ref, commit }. The profile is read from there, so it cannot be asked for the name.
//   1. the setting of this device: git config wizzed.targetBranch <branch>
//   2. the default branch of the remote repository
//   3. without any remote: the usual first branch
// The state on the remote counts before the local one, because everybody who works here can write to the local one.
// Starting a program takes a quarter of a second on some computers, so Git is asked twice and not once per question.
async function targetBranch(cwd) {
  const settings = await git(['config', '--null', '--show-scope', '--get-regexp', '^(remote\\..*\\.url|init\\.defaultbranch|wizzed\\.targetbranch)$'], { cwd, accept: [0, 1] });
  const remotes = new Set();
  let chosen, first;
  for (const [, scope, key, value] of settings.stdout.matchAll(/([^\0]*)\0([^\n\0]*)\n([^\0]*)\0/g)) {
    if (key.startsWith('remote.')) remotes.add(key.slice('remote.'.length, -'.url'.length));
    else if (key === 'init.defaultbranch') first = value;
    else if (scope === 'local' || scope === 'worktree') chosen = value;
  }
  const remote = remotes.has('origin') ? 'origin' : remotes.size === 1 ? [...remotes][0] : null, there = `refs/remotes/${remote}/`;
  const names = chosen ? [chosen] : remotes.size ? [] : [first, 'main', 'master'].filter(Boolean);
  const wanted = names.flatMap(n => [...(remote ? [there + n] : []), `refs/heads/${n}`]);
  if (!chosen && remote) wanted.push(`${there}HEAD`);
  const known = new Map();
  if (wanted.length) {
    const { stdout } = await git(['for-each-ref', '--format=%(refname) %(objectname) %(symref)', ...wanted], { cwd });
    for (const line of stdout.split('\n').filter(Boolean)) { const [name, commit, leadsTo] = line.split(' '); known.set(name, { ref: leadsTo || name, commit }); }
  }
  const found = wanted.map(ref => known.get(ref)).find(Boolean);
  if (found) return { branch: found.ref.slice((found.ref.startsWith(there) ? there : 'refs/heads/').length), ...found };
  throw new WzError(EXIT.wrongUse, 'NO_TARGET', chosen ? `The target branch "${chosen}" of this device does not exist` : 'Git does not know the default branch of this project',
    `${remote ? `git remote set-head ${remote} --auto, or ` : ''}git config wizzed.targetBranch <branch>`);
}

// The text of a file in a commit, or null if it is not there.
async function fileAt(cwd, commit, file) {
  const r = await git(['cat-file', 'blob', `${commit}:${file}`], { cwd, accept: [0, 128] });
  if (!r.exitCode) return r.stdout;
  // 128 stands for every fault. Only an answer that names nothing means "not there".
  const { stdout } = await git(['ls-tree', '--full-tree', commit, '--', file], { cwd });
  if (stdout) throw new WzError(EXIT.outside, 'GIT', `${file} could not be read from ${commit}`);
  return null;
}

// The contents of objects, asked at once: a list of { type, data } in the order of the names, null for one that is not there.
// A name is an object or "<commit>:<path>". One larger than `most` bytes comes without its data: { type, size }
async function readObjects(cwd, names, most = Infinity) {
  if (!names.length) return [];
  const ask = async (kind, list) => (await git(['cat-file', kind, '-z'], { cwd, input: list.map(n => `${n}\0`).join(''), binary: true })).stdout;
  let answers = (await ask('--batch-check', names)).toString('utf8');
  const heads = names.map(name => {
    // The name comes back as it was asked, also with a line break in it.
    const missing = `${name} missing\n`, found = answers.startsWith(missing) ? null : answers.match(/^([0-9a-f]{40,64}) (\S+) (\d+)\n/);
    if (!found && !answers.startsWith(missing)) throw new WzError(EXIT.outside, 'GIT', `Git gave no clear answer about ${name}`);
    answers = answers.slice(found ? found[0].length : missing.length);
    return found && { id: found[1], type: found[2], size: +found[3] };
  });
  const objects = [];
  for (let next = 0; next < heads.length;) {
    // In parts, so that a large project does not have to fit into the memory twice.
    const part = [];
    for (let size = 0; next + part.length < heads.length && (!part.length || size < PART);) { const h = heads[next + part.length]; part.push(h); size += h && h.size <= most ? h.size : 0; }
    next += part.length;
    const wanted = part.filter(h => h && h.size <= most), all = wanted.length ? await ask('--batch', wanted.map(h => h.id)) : Buffer.alloc(0);
    let at = 0;
    for (const h of part) {
      if (!h || h.size > most) { objects.push(h && { type: h.type, size: h.size }); continue; }
      const from = all.indexOf(10, at) + 1;
      objects.push({ type: h.type, size: h.size, data: all.subarray(from, from + h.size) });
      at = from + h.size + 1;
    }
  }
  return objects;
}

module.exports = { git, withoutPlaces, repositoryRoot, presentBranch, targetBranch, fileAt, readObjects };
