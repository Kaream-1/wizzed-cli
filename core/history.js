'use strict';
// What Git knows about a project, for its state (Spec 01, sections 5.13 and 5.14): branches, commits, worktrees and package files.
// Starting a program is slow on some computers, so Git gets few questions, however large the project is.
const fs = require('fs'), path = require('path');
const { createHash, randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { git } = require('./git.js');
const { guard, guards, openFiles } = require('./git-settings.js');
const packages = require('./packages.js');

const PACKAGES = '.wizzed/packages/', LARGE = 1_000_000;
const lines = text => text.split('\n').filter(Boolean), parts = text => text.split('\0').filter(Boolean);
const unique = list => [...new Set(list.filter(Boolean))];

// Every branch, here and as last fetched: ref → commit
async function heads(root) {
  const { stdout } = await git(['for-each-ref', '--format=%(refname) %(objectname) %(symref)', 'refs/heads', 'refs/remotes'], { cwd: root });
  return new Map(lines(stdout).map(l => l.split(' ')).filter(([, , leadsTo]) => !leadsTo).map(([ref, commit]) => [ref, commit]));
}

// The branches here that lie completely in a commit.
async function merged(root, commit) {
  const { stdout } = await git(['for-each-ref', '--format=%(refname)', `--merged=${commit}`, 'refs/heads'], { cwd: root });
  return new Set(lines(stdout));
}

// [{ path, head, branch, main, present, locked, gone }]. gone: somebody removed the folder.
async function places(root) {
  const { stdout } = await git(['worktree', 'list', '--porcelain', '-z'], { cwd: root });
  return stdout.split('\0\0').filter(Boolean).map((block, i) => {
    const field = Object.fromEntries(parts(block).map(l => { const at = l.indexOf(' '); return at < 0 ? [l, ''] : [l.slice(0, at), l.slice(at + 1)]; }));
    return { path: field.worktree, head: field.HEAD ?? null, branch: field.branch?.replace(/^refs\/heads\//, '') ?? null, main: i === 0, present: field.worktree === root, bare: 'bare' in field, locked: 'locked' in field };
  }).filter(w => !w.bare).map(w => ({ ...w, gone: !fs.existsSync(w.path) }));
}

// The same with `files`, the uncommitted ones. A folder that is gone has none. `before`: how Git was set before the last session, see core/git-settings.js.
async function worktrees(root, before) {
  const found = await places(root), settings = await guards(root, found.filter(w => !w.gone).map(w => w.path), before), unreadable = [];
  await Promise.all(found.map(async w => {
    w.files = [];
    if (w.gone) { if (w.locked) unreadable.push(`${w.path}: locked, and not there`); return; } // Locked: for example on a drive that is not connected.
    try {
      w.files = (await openFiles(w.path, before, { all: true, set: settings(w.path) })).sort();
    } catch (e) { if (!(e instanceof WzError)) throw e; unreadable.push(`${w.path}: ${e.message}`); }
  }));
  // "Could not look" is never "no difference" (section 8).
  if (unreadable.length) throw unread(unreadable);
  return found;
}
const unread = list => new WzError(EXIT.notReady, 'SOURCE_UNREADABLE', `The state cannot be worked out, because this could not be read: ${list.join('; ')}`, null,
  { errors: list.map(l => ({ code: 'SOURCE_UNREADABLE', message: l, hint: 'Without it nobody can say that there is no difference' })) });

// One checksum over the uncommitted files of a worktree. Large files count with size and time.
function checksum({ path: folder, files }) {
  const sum = createHash('sha256');
  for (const f of files) {
    const file = path.join(folder, f);
    sum.update(`${f}\0`);
    try {
      const s = fs.lstatSync(file);
      sum.update(s.isFile() && s.size <= LARGE ? fs.readFileSync(file) : `${s.size} ${s.mtimeMs}`);
    } catch (e) { if (e.code !== 'ENOENT') throw e; sum.update('gone'); }
  }
  return sum.digest('hex');
}

// The commits that can be reached from `from` and not from `without`, children before parents: sha → { sha, tree, parents, author, message, files, index }
// `author` says who wrote it and when. Both stay when a commit is moved to another place.
// For a merge, `files` are those that differ from all parents. Commits that do not exist here are left out.
async function commits(root, from, without) {
  const mark = `\x01${randomBytes(8).toString('hex')}`; // A message cannot contain it.
  const { stdout } = await git(['log', '--ignore-missing', '--stdin', '--topo-order', '-c', '--name-only', '-z', '--no-renames', '--no-show-signature', '--no-color', `--format=${mark}%H %T %P%x00%ae %at%x00%B%x00`],
    { cwd: root, input: [...from, ...without.map(c => `^${c}`)].join('\n') + '\n' });
  const all = new Map();
  stdout.split(mark).slice(1).forEach((block, index) => {
    const [ids, author, message, ...names] = block.split('\0'), [sha, tree, ...parents] = ids.trimEnd().split(' ');
    const first = names.findIndex(n => n !== '' && n !== '\n');
    all.set(sha, { sha, tree, parents, author, message, files: first < 0 ? [] : names.slice(first).map((n, i) => i ? n : n.replace(/^\n/, '')).filter(Boolean), index });
  });
  return all;
}

// For questions about the order of commits. What is not in the log belongs to the past.
function order(log) {
  const parents = [...log.values()].map(c => c.parents.map(p => log.get(p)?.index).filter(i => i !== undefined)), memo = new Map();
  // One byte per commit: 1 if it can be reached from the start.
  function reached(start) {
    if (!memo.has(start)) {
      const seen = new Uint8Array(parents.length), open = [start];
      seen[start] = 1;
      while (open.length) for (const p of parents[open.pop()]) if (!seen[p]) { seen[p] = 1; open.push(p); }
      memo.set(start, seen);
    }
    return memo.get(start);
  }
  // True if `a` is `b` or comes before it, null if the log alone does not tell.
  return function isAncestor(a, b) {
    if (a === b) return true;
    const goal = log.get(a), start = log.get(b);
    if (!start) return false;
    return goal ? reached(start.index)[goal.index] === 1 : null;
  };
}

// The trees of commits. One that is not there does not exist here (any more).
async function trees(root, list) {
  if (!list.length) return new Map();
  const { stdout } = await git(['cat-file', '--batch-check'], { cwd: root, input: list.map(c => `${c}^{tree}\n`).join('') });
  return new Map(lines(stdout).map((l, i) => [list[i], l.split(' ')]).filter(([, [, type]]) => type === 'tree').map(([c, [tree]]) => [c, tree]));
}

// The objects that lie at paths of trees: a function (tree, path) → { id, type } or null
async function objectsAt(root, places) {
  const wanted = unique(places.filter(([, p]) => p !== '').map(p => p.join(':'))), found = new Map();
  if (wanted.length) {
    const { stdout } = await git(['cat-file', '--batch-check=%(objectname) %(objecttype)'], { cwd: root, input: wanted.map(w => `${w}\n`).join('') });
    stdout.split('\n').forEach((l, i) => found.set(wanted[i], l.endsWith(' missing') ? null : { id: l.split(' ')[0], type: l.split(' ')[1] }));
  }
  return (tree, p) => p === '' ? { id: tree, type: 'tree' } : found.get(`${tree}:${p}`);
}

// Which files differ between two trees below some paths: [[a, b, paths], …] → a function (a, b, paths) → list of files, undefined for
// what was not asked. `found` keeps the answers of several calls. Only the named folders are compared: two whole trees of a large
// project take a hundred times as long.
async function differ(root, questions, found = new Map()) {
  const open = questions.flatMap(([a, b, paths]) => a === b ? [] : paths.map(p => [a, b, p])).filter(q => !found.has(q.join(' '))), folders = new Map();
  const at = await objectsAt(root, open.flatMap(([a, b, p]) => [[a, p], [b, p]]));
  for (const [a, b, p] of open) {
    const key = `${a} ${b} ${p}`, one = at(a, p), other = at(b, p), isFolder = x => x?.type === 'tree';
    if (one?.id === other?.id) found.set(key, []);
    else if (!isFolder(one) && !isFolder(other)) found.set(key, [p]);
    else {
      const nothing = a.length === 40 ? '4b825dc642cb6eb9a060e54bf8d69288fbee4904' : '6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321'; // Git knows the empty folder in every project.
      folders.set(key, { pair: `${isFolder(one) ? one.id : nothing} ${isFolder(other) ? other.id : nothing}`, p, file: (one && !isFolder(one)) || (other && !isFolder(other)) ? [p] : [] });
    }
  }
  const wanted = unique([...folders.values()].map(f => f.pair)), files = new Map();
  if (wanted.length) {
    const { stdout } = await git(['diff-tree', '--stdin', '-r', '-z', '--name-only', '--no-renames'], { cwd: root, input: wanted.map(w => `${w}\n`).join('') });
    let at = 0;
    wanted.forEach((w, i) => {
      const from = at + w.length + 1, next = wanted[i + 1];
      if (!stdout.startsWith(`${w}\n`, at)) throw new WzError(EXIT.outside, 'GIT', 'git diff-tree gave an unexpected answer');
      // The next pair begins the text or follows the end of a name.
      let end = stdout.length;
      if (next !== undefined) end = stdout.startsWith(`${next}\n`, from) ? from : stdout.indexOf(`\0${next}\n`, from) + 1;
      files.set(w, parts(stdout.slice(from, end)));
      at = end;
    });
  }
  for (const [key, { pair, p, file }] of folders) found.set(key, [...file, ...files.get(pair).map(f => p ? `${p}/${f}` : f)]);
  return (a, b, paths) => {
    const all = a === b ? [] : paths.map(p => found.get(`${a} ${b} ${p}`));
    return all.includes(undefined) ? undefined : all.flat();
  };
}

// Of these merges, those that hold more than Git would have made of their parents by itself. Git does the merges again for it, with the merge drivers of the project.
async function changedMerges(root, list, before) {
  if (!list.length) return new Set();
  const mark = `\x01${randomBytes(8).toString('hex')}`;
  const { stdout } = await git(['show', '--remerge-diff', '--name-only', '-z', '--no-show-signature', '--no-color', `--format=${mark}%H%x00`, ...list], { cwd: root, set: await guard(root, before) });
  return new Set(stdout.split(mark).slice(1).filter(b => b.split('\0').slice(1).some(n => n.trim())).map(b => b.slice(0, b.indexOf('\0'))));
}

// The IDs of the packages that have a file in a commit.
async function packageNames(root, commit) {
  const { stdout } = await git(['ls-tree', '--full-tree', '--name-only', '-z', commit, PACKAGES], { cwd: root });
  return parts(stdout).filter(f => f.endsWith('.json')).map(f => f.slice(PACKAGES.length, -'.json'.length));
}

// The package files for pairs [commit, id]: a function (commit, id) → { blob, value } or null
async function packageFiles(root, pairs, { broken = false } = {}) {
  const wanted = [...new Map(pairs.map(p => [p.join(' '), p])).values()], found = new Map();
  if (!wanted.length) return () => null;
  const { stdout } = await git(['cat-file', '--batch'], { cwd: root, binary: true, input: wanted.map(([c, n]) => `${c}:${PACKAGES}${n}.json\n`).join('') });
  const read = new Map();
  let at = 0;
  for (const [c, n] of wanted) {
    const end = stdout.indexOf(10, at), head = stdout.toString('utf8', at, end).split(' ');
    at = end + 1;
    if (head.at(-1) === 'missing') continue;
    const [blob, , size] = head, key = `${blob} ${n}`;
    const parse = () => { try { return packages.parse(stdout.toString('utf8', at, at + +size), `${PACKAGES}${n}.json in ${c.slice(0, 12)}`, n); } catch (e) { if (broken && e instanceof WzError) return null; throw e; } };
    if (!read.has(key)) read.set(key, { blob, value: parse() });
    found.set(`${c} ${n}`, read.get(key));
    at += +size + 1;
  }
  return (c, n) => found.get(`${c} ${n}`) ?? null;
}

module.exports = { heads, merged, places, worktrees, unread, checksum, commits, order, trees, differ, changedMerges, packageNames, packageFiles, unique };
