'use strict';
// The settings of Git in a project. A session can write there, also a program that Git starts by itself: a filter, a merge driver, a file monitor, one that
// signs. Such a program must not run with the rights of wz. core/git.js switches off what wz never needs. This file takes back what a session changed, for
// each call of Git that reads or writes the files of a worktree. What the person set for all projects, and what stood in the project before, stays.
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const { WzError } = require('./envelope.js');
const { git } = require('./git.js');
const journal = require('./journal.js');

const PACKET = 'packet@'; // Begins the key of the journal entry before each session.
// Settings that decide where Git sends something, and which programs it starts on the way.
const LEADING = '^(remote|url|credential|http|include|includeif|filter|ssh|protocol|gpg|hook)\\.|^core\\.(sshcommand|gitproxy|hookspath|askpass|fsmonitor|worktree|alternaterefscommand)$|^gc\\.recentobjectshook$|^merge\\..+\\.driver$|^push\\.';
// Those of them that name a program for the files of a worktree or for a commit.
const PROGRAMS = '^(filter\\..+\\.(clean|smudge|process|required)|merge\\..+\\.driver|gpg\\.(.+\\.)?program|gpg\\.ssh\\.defaultkeycommand)$', isProgram = new RegExp(PROGRAMS, 's');
const HERE = ['local', 'worktree'], PLACED = /^(includeif\.|extensions\.worktreeconfig$)/; // These can say something else in each worktree.
// What takes the place of a program that nobody but the session named. An empty filter changes nothing. The others are what Git does without the setting.
const SIGNS = { 'gpg.program': 'gpg', 'gpg.openpgp.program': 'gpg', 'gpg.x509.program': 'gpgsm', 'gpg.ssh.program': 'ssh-keygen' }, SAME = { 'gpg.program': 'gpg.openpgp.program', 'gpg.openpgp.program': 'gpg.program' };
const usual = name => name.startsWith('merge.') ? 'git merge-file --marker-size=%L %A %O %B' : SIGNS[name] ?? (name.endsWith('.required') ? 'false' : '');

// { own, outer }: name → its values. `own` are those of the project, also from a file that its settings include.
async function read(place, pattern) {
  const { stdout } = await git(['config', '--null', '--show-scope', '--get-regexp', pattern], { cwd: place, accept: [0, 1] }), own = {}, outer = {}, parts = stdout.split('\0');
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const one = parts[i + 1], at = one.indexOf('\n');
    ((HERE.includes(parts[i]) ? own : outer)[at < 0 ? one : one.slice(0, at)] ??= []).push(at < 0 ? null : one.slice(at + 1));
  }
  return { own, outer };
}
// The settings of the project that a session could change to lead wz elsewhere.
const leadingSettings = async root => (await read(root, LEADING)).own;

// One checksum over them for the journal: an address can hold a password.
const digestOf = settings => createHash('sha256').update(JSON.stringify(Object.entries(settings).sort(([a], [b]) => a < b ? -1 : 1))).digest('hex');
const programsOf = settings => Object.fromEntries(Object.entries(settings).filter(([name]) => isProgram.test(name)));
const changedSettings = (before, now) => [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(n => JSON.stringify(before[n]) !== JSON.stringify(now[n])).sort();

// What the journal of a session keeps, so that a later wz knows how it was before.
const noted = settings => ({ settings: digestOf(settings), programs: digestOf(programsOf(settings)) });

// The last session of a project that wz started: { claimId, at, settings, programs } with the checksums from before it, or null.
const lastSession = journals => journals.flatMap(({ claimId, entries }) => entries.filter(e => e.action === 'record' && e.key.startsWith(PACKET)).map(e => ({ claimId, at: e.at, programs: null, ...e.result }))).reduce((a, b) => a && a.at > b.at ? a : b, null);
// How the programs of the project were before it, for `guard`: a checksum, or undefined if there was none.
const lastKnown = journals => lastSession(journals)?.programs;
async function known(project) {
  try { return lastKnown(await journal.readAll(project)); } catch (e) { if (e instanceof WzError) return null; throw e; }
}

// The settings for a call of Git that looks at the files of `place`: name → value. They take back each program of the project that is not as it was `before`:
//   the settings from before the session, or the checksum of its programs: if that differs, no program of the project is trusted
//   undefined: no session worked here, so everything is trusted       null: nothing is known, so nothing is
function takenBack({ own, outer }, before) {
  if (before === undefined) return {};
  const all = programsOf(own), was = typeof before !== 'string' ? before : digestOf(all) === before ? all : null;
  const value = name => was?.[name]?.at(-1) ?? outer[name]?.at(-1);
  return Object.fromEntries(Object.keys(all).filter(n => JSON.stringify(was?.[n]) !== JSON.stringify(all[n])).map(n => [n, value(n) ?? (SAME[n] && value(SAME[n])) ?? usual(n)]));
}
const guard = async (place, before) => before === undefined ? {} : takenBack(await read(place, PROGRAMS), before);

// The same for several worktrees of one project, with one question for all if they cannot differ: place → settings
async function guards(root, places, before) {
  if (before === undefined) return () => ({});
  const all = await read(root, `${PROGRAMS}|^includeif\\.|^extensions\\.worktreeconfig$`), one = takenBack(all, before);
  if (![...Object.keys(all.own), ...Object.keys(all.outer)].some(n => PLACED.test(n))) return () => one;
  const each = new Map(await Promise.all(places.map(async p => [p, await guard(p, before)])));
  return place => each.get(place);
}

// The submodules that are filled here. Git starts itself again in each of them, with the settings that lie there. The guard of the outer project does not
// know the programs that these name. So wz never lets Git go into one, and looks there itself.
async function submodules(place, index) {
  const { stdout } = await git(['ls-files', '--stage', '-z'], { cwd: place, index });
  return stdout.split('\0').filter(l => l.startsWith('160000 ')).map(l => l.slice(l.indexOf('\t') + 1)).filter(p => fs.existsSync(path.join(place, p, '.git')));
}
const inside = before => before === undefined ? undefined : null; // Nobody noted what stood in the settings of a submodule.

async function dirtySubmodules(place, before) {
  const all = await submodules(place), dirty = await Promise.all(all.map(async p => {
    const at = path.join(place, p);
    return (await openFiles(at, before, { set: await guard(at, inside(before)), git: ['--git-dir=.git', '--work-tree=.'] })).length > 0;
  }));
  return all.filter((_, i) => dirty[i]);
}

// What is not committed in a worktree: its paths. `all`: each new file and not only its folder. `set`: from `guards`, if it is there already.
async function openFiles(place, before, { all = false, set, git: first = [] } = {}) {
  const [{ stdout }, inner] = await Promise.all([
    Promise.resolve(set ?? guard(place, before)).then(s => git([...first, 'status', '--porcelain', '-z', '--no-renames', '--ignore-submodules=dirty', ...(all ? ['--untracked-files=all'] : [])], { cwd: place, set: s })),
    dirtySubmodules(place, inside(before)),
  ]);
  return [...new Set([...stdout.split('\0').filter(Boolean).map(l => l.slice(3)), ...inner])];
}

// Adds everything that lies in a worktree to its index, or to `index`. `lenient`: a file that cannot be read stops nothing. Returns whether all was read.
async function addAll(place, { set, index, lenient = false }) {
  // "git add" goes into each submodule, whatever the settings say. So these are left out there, and only their commits are added.
  const inner = await submodules(place, index), list = [':/', ...inner.map(p => `:(top,exclude,literal)${p}`)];
  const { exitCode } = await git(['add', '--all', ...(lenient ? ['--ignore-errors'] : []), '--pathspec-from-file=-', '--pathspec-file-nul'], { cwd: place, index, set, accept: lenient ? [0, 1] : [0], input: list.map(p => `${p}\0`).join('') });
  if (inner.length) await git(['update-index', '-z', '--stdin'], { cwd: place, index, set, input: inner.map(p => `${p}\0`).join('') });
  return !exitCode;
}

module.exports = { PACKET, leadingSettings, digestOf, programsOf, changedSettings, noted, lastSession, lastKnown, known, guard, guards, dirtySubmodules, openFiles, addAll };
