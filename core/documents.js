'use strict';
// The documentation of a project (Spec 01, section 5.15): which kinds are missing, whether links lead somewhere, whether examples give
// what they say, and whether each entry point is named. A command sees no more than that; whether a text is right is for the reviewer.
const fs = require('fs'), path = require('path');
const { WzError } = require('./envelope.js');
const { git } = require('./git.js');
const { matches } = require('./paths.js');
const { atCommit } = require('./copy.js');
const markdown = require('./markdown.js');
const examples = require('./examples.js');

const SECONDS = 120, SHOWN = 10; // For one command of an example or for the entry points; so many old faults are shown.
const { kinds: KINDS, entryPointsIn: NAMING } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'defaults.json'), 'utf8')).documentation;
const some = (patterns, file) => patterns.some(pattern => matches(pattern, file));

// The files of a commit: path → { blob, type }
async function tree(root, commit) {
  const { stdout } = await git(['ls-tree', '-r', '-z', '--full-tree', commit], { cwd: root });
  return new Map(stdout.split('\0').filter(Boolean).map(l => { const [, type, blob, file] = l.match(/^\d+ (\w+) ([0-9a-f]+)\t([\s\S]+)$/); return [file, { type, blob }]; }));
}

// The files in the worktree, also those that are not committed yet, without ignored and deleted ones.
async function filesHere(root) {
  const list = async (...options) => (await git(['ls-files', '-z', ...options], { cwd: root })).stdout.split('\0').filter(Boolean), gone = new Set(await list('--deleted'));
  return (await list('--cached', '--others', '--exclude-standard')).filter(f => !gone.has(f));
}

// The texts of files of a tree: path → text
async function texts(root, files, wanted) {
  const list = [...new Set(wanted)].filter(f => files.get(f)?.type === 'blob'), found = new Map();
  if (!list.length) return found;
  const { stdout } = await git(['cat-file', '--batch'], { cwd: root, binary: true, input: list.map(f => `${files.get(f).blob}\n`).join('') });
  let at = 0;
  for (const file of list) {
    const end = stdout.indexOf(10, at), size = +stdout.toString('utf8', at, end).split(' ')[2];
    found.set(file, stdout.toString('utf8', end + 1, end + 1 + size));
    at = end + size + 2;
  }
  return found;
}

// --- Kinds of documentation (R1-30) ---

// The component of a file is the one with the longest path that holds it.
const componentOf = (profile, file) => profile.components.filter(c => c.path === '.' || file === c.path || file.startsWith(`${c.path}/`)).sort((a, b) => b.path.length - a.path.length)[0]?.id;

// What no file serves: [{ component, kind, reason }]. reason is null, or why the profile leaves it out.
function missing(profile, files, components = profile.components.map(c => c.id)) {
  const serves = (component, kind) => (profile.documents ?? []).some(d => d.kinds.includes(kind) && d.components.includes(component) && files.some(f => some(d.paths, f)));
  return profile.components.filter(c => components.includes(c.id)).flatMap(c => Object.keys(KINDS).filter(kind => !serves(c.id, kind))
    .map(kind => ({ component: c.id, kind, reason: c.documentsLeftOut?.find(x => x.kind === kind)?.reason ?? null })));
}

// Paths of the profile that match no file: [{ place, pattern }]
const absent = (profile, files) => (profile.documents ?? []).flatMap((d, i) => d.paths.map((pattern, j) => ({ place: `documents[${i}].paths[${j}]`, pattern })).filter(x => !files.some(f => matches(x.pattern, f))));

// The same for people: { warnings, lines }
function report(gaps) {
  const open = gaps.filter(g => g.reason === null), byComponent = Map.groupBy(open, g => g.component);
  return {
    warnings: open.length ? [{ code: 'NO_DOCUMENT', message: `No documentation of these kinds: ${[...byComponent].map(([c, list]) => `${c}: ${list.map(g => g.kind).join(', ')}`).join('; ')}`,
      hint: 'Name its files in the profile under documents, or give a reason under documentsLeftOut' }] : [],
    lines: gaps.filter(g => g.reason !== null).map(g => `Left out in the profile: ${g.component}, documentation of the kind ${g.kind}: ${g.reason}`),
  };
}

// For the final check: the components that the change touches, at its commit.
async function gapsOf(root, profile, commit, paths) {
  return missing(profile, [...(await tree(root, commit)).keys()], [...new Set(paths.map(p => componentOf(profile, p)))]);
}

// --- Faults of a commit, compared with the point where the change began ---

// Which faults the change brings. Both sides are { files, faults }. The same fault counts as often as it was there before, and in a
// document that was moved it is still the same.
function compare(now, then) {
  const pool = new Map(), take = key => { const n = pool.get(key) ?? 0; pool.set(key, n - 1); return n > 0; };
  for (const f of then.faults) pool.set(`${f.file}\0${f.what}`, (pool.get(`${f.file}\0${f.what}`) ?? 0) + 1);
  const gone = [...new Set(then.faults.map(f => f.file))].filter(file => !now.files.has(file));
  const isOld = f => take(`${f.file}\0${f.what}`) || (!then.files.has(f.file) && gone.some(file => take(`${file}\0${f.what}`)));
  const old = now.faults.filter(isOld);
  return { fresh: now.faults.filter(f => !old.includes(f)), old };
}

const line = f => `${f.file}${f.line ? `:${f.line}` : ''}: ${f.message}`;

// The result of one check. `notRun` is { reason, message } if a part could not be looked at.
function conclude(log, { fresh, old, notRun = null, good, notes = [] }) {
  const all = [...old.slice(0, SHOWN).map(f => `old: ${line(f)}`), ...(old.length > SHOWN ? [`old: ${old.length - SHOWN} more`] : [])];
  fs.appendFileSync(log, [...old.map(f => `old: ${line(f)}`), ...fresh.map(line), ''].join('\n'));
  if (fresh.length) return { result: 'failed', reason: null, message: `${fresh.length} ${fresh.length === 1 ? 'fault' : 'faults'} by this change: ${line(fresh[0])}`, notes: [...all, ...notes] };
  if (notRun) return { result: 'not_run', ...notRun, notes: [...all, ...notes] };
  return { result: 'passed', reason: null, message: good, notes: [...all, ...notes] };
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const named = (profile, files, kinds = Object.keys(KINDS)) => [...files.keys()].filter(f => profile.documents?.some(d => d.kinds.some(k => kinds.includes(k)) && some(d.paths, f)));

// --- Links (R1-31) ---

const OUTSIDE = /^(?:[a-z][a-z0-9+.-]+:|\/\/)/i, LINES = /^L\d+(?:C\d+)?(?:-L\d+(?:C\d+)?)?$/;

// Where an address leads: { file, anchor }, { outside: true } or { fault }.
function follow(from, address) {
  if (OUTSIDE.test(address)) return { outside: true };
  const [, way, anchor] = address.match(/^([^?#]*)(?:\?[^#]*)?(?:#([\s\S]*))?$/);
  if (!way && !address) return { fault: 'an empty link' };
  let parts;
  try { parts = [decodeURIComponent(way), anchor && decodeURIComponent(anchor)]; } catch { return { fault: `"${address}" is not a valid address` }; }
  if (!way) return { file: from, anchor: parts[1] };
  const file = path.posix.normalize(way.startsWith('/') ? parts[0].slice(1) : path.posix.join(path.posix.dirname(from), parts[0])).replace(/(?<=.)\/$/, '');
  return file === '..' || file.startsWith('../') ? { outside: true } : { file, anchor: parts[1] };
}

// Every link of the documents that leads nowhere, at one commit.
async function deadLinks(root, commit, profile) {
  const files = await tree(root, commit), docs = named(profile, files), folders = new Set(['.']), known = new Map();
  for (const f of files.keys()) for (let d = path.posix.dirname(f); !folders.has(d); d = path.posix.dirname(d)) folders.add(d);
  const parts = [...files].filter(([, x]) => x.type === 'commit').map(([f]) => `${f}/`); // Other repositories inside this one.
  const parse = async list => { for (const [f, text] of await texts(root, files, list.filter(x => markdown.readable(x) && !known.has(x)))) known.set(f, markdown.read(f, text)); };
  await parse(docs);
  const page = f => folders.has(f) ? [...files.keys()].find(x => path.posix.dirname(x) === f && /^readme\.(md|markdown)$/i.test(path.posix.basename(x))) : f;
  const links = docs.filter(d => known.has(d)).flatMap(doc => known.get(doc).links.map(l => ({ file: doc, ...l, to: follow(doc, l.target) })));
  await parse(links.filter(l => l.to.anchor && page(l.to.file)).map(l => page(l.to.file)));
  const lower = new Map([...files.keys(), ...folders].map(f => [f.toLowerCase(), f]));
  const problem = ({ to }) => {
    if (to.fault) return to.fault;
    if (to.outside || parts.some(p => `${to.file}/`.startsWith(p))) return null;
    if (!files.has(to.file) && !folders.has(to.file)) { const near = lower.get(to.file.toLowerCase()); return `leads to ${to.file}, which is not there${near ? `; there is ${near}` : ''}`; }
    const target = page(to.file), read = known.get(target);
    if (!to.anchor || to.anchor === 'top' || !read || read.anchors.has(to.anchor) || read.anchors.has(to.anchor.toLowerCase()) || LINES.test(to.anchor)) return null;
    return `leads to the place "${to.anchor}", which is not in ${target}`;
  };
  const faults = links.map(l => [l, problem(l)]).filter(([, p]) => p).map(([l, p]) => ({ file: l.file, line: l.line, what: l.target, message: `the link "${l.target}" ${p}` }));
  for (const { place, pattern } of absent(profile, [...files.keys()])) faults.push({ file: 'the profile', what: pattern, message: `${place}: no file matches "${pattern}"` });
  return { files, faults, links: links.length, outside: links.filter(l => l.to.outside).length, docs: docs.length, unread: docs.filter(d => !known.has(d)) };
}

const linkCheck = (profile, { commit, base }) => ({
  id: 'wz.links', purpose: 'documented', stage: 'full', needs: [],
  async work({ root, log }) {
    const now = await deadLinks(root, commit, profile), then = now.faults.length ? await deadLinks(root, base, profile) : { faults: [], files: new Map() };
    const notes = [];
    if (now.outside) notes.push(`not checked: ${count(now.outside, 'address', 'addresses')} outside the project`);
    if (now.unread.length) notes.push(`not checked: ${count(now.unread.length, 'document')} in a form that wz cannot read, such as ${now.unread[0]}`);
    return conclude(log, { ...compare(now, then), good: `${count(now.links - now.outside, 'link')} in ${count(now.docs - now.unread.length, 'document')}`, notes });
  },
});

// --- Examples (R1-31) ---

async function examplesAt(root, commit, profile) {
  const files = await tree(root, commit), docs = named(profile, files).filter(markdown.readable), read = await texts(root, files, docs);
  const all = docs.map(file => ({ file, ...examples.find(markdown.read(file, read.get(file))) }));
  return { files, all, unmarked: all.reduce((n, d) => n + d.unmarked, 0) };
}

const exampleCheck = (profile, { commit, base }) => ({
  id: 'wz.examples', purpose: 'documented', stage: 'full', needs: [],
  async work(place) {
    const { root, log } = place, now = await examplesAt(root, commit, profile), marked = now.all.reduce((n, d) => n + d.examples.length, 0);
    // What stands alone in a document, one after the other; a later example can need what an earlier one made.
    const tryAll = async docs => {
      const faults = [], notRun = [];
      for (const d of docs) for (const e of d.examples) {
        const r = await examples.run(e, { ...place, seconds: SECONDS });
        if (r.notRun) notRun.push({ file: d.file, line: e.line, ...r.notRun });
        else if (r.fault) faults.push({ file: d.file, line: e.line, example: e.what, what: `${e.what}\0${r.kind}`, message: r.fault });
      }
      return { faults, notRun };
    };
    const notes = now.unmarked ? [`not checked: ${count(now.unmarked, 'example')} without the mark`] : [];
    if (!marked) return conclude(log, { fresh: [], old: [], good: 'no marked example', notes });
    const own = await examples.untracked(root), clean = () => examples.removeNew(root, own);
    try {
      const { faults, notRun } = await tryAll(now.all);
      let old = { faults: [] }, then = { files: new Map(), all: [] };
      if (faults.length) then = await examplesAt(root, base, profile);
      const failing = new Set(faults.map(f => f.example)), again = then.all.filter(d => d.examples.some(e => failing.has(e.what)));
      if (again.length) { await clean(); old = await atCommit(root, commit, base, () => tryAll(again)); }
      const first = notRun[0];
      return conclude(log, { ...compare({ files: now.files, faults }, { files: then.files, faults: old.faults }), good: `${count(marked, 'example')} gave what ${marked === 1 ? 'it says' : 'they say'}`, notes,
        notRun: first && { reason: first.reason, message: `${count(notRun.length, 'example')} could not run: ${line(first)}` } });
    } finally { await clean(); }
  },
});

// --- Entry points (R1-32) ---

// Whether a text names it: as a whole word, so that "--final" is not found in "--final-only".
function names(text, name) {
  const literal = name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}_\\-./$@])${literal}(?![\\p{L}\\p{N}_]|[\\-./:][\\p{L}\\p{N}_])`, 'u').test(text);
}

// What the command names at the present state of the copy: { list } or { why, reason }
async function entryPoints(profile, { root, env, control, log, signal }) {
  const words = profile.entryPoints, out = `${log}.names`;
  try {
    const r = await control.run(words, { cwd: root, env, log: out, errors: log, seconds: SECONDS, signal });
    const text = fs.readFileSync(out, 'utf8');
    if (r.ended === 'stopped') return { reason: 'stopped_by_person', why: 'stopped' };
    const list = [...new Set(text.split(/\r?\n/).map(l => l.trim()).filter(Boolean))];
    const why = r.ended === 'timeout' ? `gave no answer within ${SECONDS} seconds` : r.exitCode !== 0 ? `ended with ${r.exitCode}` : list.length ? null : 'named nothing';
    return why ? { reason: 'missing_need: entryPoints', why: `"${words.join(' ')}" ${why}` } : { list };
  } catch (e) {
    if (!(e instanceof WzError)) throw e;
    return { reason: `missing_need: ${e.code === 'COMMAND_NOT_FOUND' ? words[0] : 'entryPoints'}`, why: e.message };
  } finally { fs.rmSync(out, { force: true }); }
}

async function undocumented(root, commit, profile, list) {
  const files = await tree(root, commit), all = [...(await texts(root, files, named(profile, files, NAMING))).values()].flatMap(t => [t, t.replace(/\\([!-/:-@[-`{-~])/g, '$1')]);
  return list.filter(name => !all.some(text => names(text, name)));
}

const entryCheck = (profile, { commit, base }) => ({
  id: 'wz.entry-points', purpose: 'documented', stage: 'full', needs: [],
  async work(place) {
    const { root, log } = place, none = { fresh: [], old: [] }, now = await entryPoints(profile, place);
    if (now.why) return conclude(log, { ...none, notRun: { reason: now.reason, message: now.why } });
    const gaps = await undocumented(root, commit, profile, now.list), good = `${count(now.list.length, 'entry point')}, ${gaps.length ? `${gaps.length} not named in a document since before this change` : 'each named in a document'}`;
    if (!gaps.length) return conclude(log, { ...none, good });
    const then = await atCommit(root, commit, base, () => entryPoints(profile, place));
    if (then.why) return conclude(log, { ...none, notRun: { reason: then.reason, message: `Not named in a document of the kind ${NAMING.join(' or ')}: ${gaps.join(', ')}. Whether this is new cannot be told: before the change ${then.why}` } });
    const before = new Set(await undocumented(root, base, profile, then.list));
    const fault = name => ({ file: 'entry points', what: name, message: `"${name}" is named in no document of the kind ${NAMING.join(' or ')}` });
    return conclude(log, { fresh: gaps.filter(n => !before.has(n)).map(fault), old: gaps.filter(n => before.has(n)).map(fault), good });
  },
});

// The checks that every final check adds for this profile. `at` is { commit, base }.
const checks = (profile, at) => [...(profile.documents ? [linkCheck(profile, at), exampleCheck(profile, at)] : []), ...(profile.entryPoints ? [entryCheck(profile, at)] : [])];

// What cannot be checked because the profile does not name it.
const notNamed = profile => [
  ...(profile.documents ? [] : ['links and examples: the profile names no document']),
  ...(profile.entryPoints ? [] : ['entry points: the profile names no command that lists them']),
];

module.exports = { entryPoints, tree, filesHere, componentOf, missing, absent, report, gapsOf, line, follow, deadLinks, examplesAt, names, undocumented, checks, notNamed, compare, conclude };
