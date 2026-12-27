'use strict';
// Changes to accepted work that reached the target branch without a decision (R12-02). They say what the owner did, and never why. A commit counts
//   if it changes or removes lines that an accepted package brought, or adds some between two of them
//   if it is a squash merge of an accepted change that holds something else than was accepted
//   if it is a merge of an accepted branch that holds more than Git makes by itself
const { git } = require('./git.js');
const { guard } = require('./git-settings.js');
const { patchOf } = require('./accepted.js');
const history = require('./history.js');

const AT_ONCE = 4, HUNK = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/;
const asked = async (root, words, set) => (await git(['-c', 'core.quotePath=false', ...words], { cwd: root, set })).stdout, ask = (root, ...words) => asked(root, words);
const PLAIN = ['--no-ext-diff', '--no-textconv', '--no-color', '--no-renames'], exactly = file => `:(top,literal)${file}`; // A name can hold signs that Git reads as a pattern.

// [{ path, added, removed }], null for a file that has no lines
const numbers = text => text.split('\0').filter(l => l.trim()).map(l => l.trim().split('\t')).map(([a, r, ...path]) => ({ path: path.join('\t'), added: a === '-' ? null : +a, removed: r === '-' ? null : +r }));
const countsOf = async (root, from, to, files) => numbers(await ask(root, 'diff', ...PLAIN, '--numstat', '-z', from, to, '--', ...files.map(exactly)));

// The patch of each file, without the lines around it. One question for all: starting Git costs more than its answer.
async function patches(root, from, to, files) {
  const of = async list => (await ask(root, 'diff', ...PLAIN, '--unified=0', from, to, '--', ...list.map(exactly))).split(/^(?=diff --git )/m).filter(Boolean), all = await of(files);
  if (all.length === files.length) return all;
  const each = []; // A file that became a link, or the other way round, has two patches.
  for (const f of files) each.push((await of([f])).join(''));
  return each;
}
// Which commits wrote the lines of `file` that a change touches.
async function writers(root, from, file, change) {
  if (/^new file mode /m.test(change)) return [];
  // Without lines, the last commit that wrote the file counts for all of it.
  if (/^Binary files .* differ$/m.test(change) || /^[-+]Subproject commit /m.test(change)) return (await ask(root, 'log', '-1', '--format=%H', from, '--', exactly(file))).split('\n').filter(Boolean);
  const ranges = change.split('\n').flatMap(l => { const m = HUNK.exec(l); return m && +m[1] ? [{ at: +m[1], count: +(m[2] ?? 1) }] : []; }); // Line 0: something new above everything.
  if (!ranges.length) return [];
  const lines = (await ask(root, 'blame', '--no-textconv', '--porcelain', from, '--', file)).split('\n').flatMap(l => /^([0-9a-f]{40,64}) \d+ \d+/.exec(l)?.[1] ?? []);
  return ranges.flatMap(({ at, count }) => {
    if (count) return lines.slice(at - 1, at - 1 + count);
    const [above, below] = [lines[at - 1], lines[at]]; // Only something in the middle of a work belongs to it.
    return above && above === below ? [above] : [];
  });
}

// `given`: the decisions, the oldest first. `arrived`: from core/accepted.js. `own(sha)`: whether a commit is the work of a package.
// `adopted`: commit → the package to which the owner added it by hand. For that package it stays a change after the yes; for the others it is work.
// `settings`: how Git was set before the last session, see core/git-settings.js.
// → Map: package → [{ commit, at, from, files: [{ path, added, removed }] }]. `from` is null for a merge: there Git itself shows it.
async function changes({ root, target }, given, arrived, { own, adopted, settings }) {
  const found = new Map(), said = accepted => given.filter(d => d.package && d.decision === 'accept' && accepted(d));
  const strange = arrived.strange.map(s => s.commit).filter(c => !own(c));
  if (!strange.length) return found;
  const log = await history.commits(root, [target.commit], [arrived.since]), brought = new Map(), places = new Set(); // package → its commits on the target branch; files that hold work of a package
  const bring = (name, list) => { brought.set(name, new Set([...brought.get(name) ?? [], ...list.map(c => c.sha)])); for (const c of list) for (const f of c.files) places.add(f); };
  for (const l of arrived.landed) if (l.package) {
    const d = given.findLast(x => x.commit === l.commit);
    bring(l.package, l.how === 'squashed' || !d?.details.base ? [log.get(l.as)].filter(Boolean) : [...(await history.commits(root, [l.commit], [d.details.base])).values()]);
  }
  const waiting = said(d => d.details.files?.length && !arrived.landed.some(l => l.commit === d.commit)), merges = await history.changedMerges(root, strange.filter(c => log.get(c)?.parents.length > 1), settings);
  const note = (name, c, from, files) => { if (files.length && (adopted.get(c.sha) ?? name) === name) found.set(name, [...found.get(name) ?? [], { commit: c.sha, at: new Date(+c.author.split(' ').at(-1) * 1000).toISOString(), from, files }]); };

  for (const sha of strange.reverse()) {
    const c = log.get(sha);
    if (!c?.parents.length) continue;
    if (c.parents.length > 1) {
      const names = merges.has(sha) ? [...brought].filter(([, list]) => c.parents.some(p => list.has(p))).map(([n]) => n) : [];
      if (names.length) { const files = numbers(await asked(root, ['show', '--no-textconv', '--remerge-diff', '--numstat', '-z', '--format=', '--no-color', sha], await guard(root, settings))); for (const n of names) note(n, c, null, files); }
      continue;
    }
    const [from] = c.parents, squash = waiting.find(d => d.details.files.every(f => c.files.includes(f.path)));
    if (squash) {
      waiting.splice(waiting.indexOf(squash), 1);
      const now = await patchOf(root, from, sha), other = now.filter(f => !squash.details.files.some(x => x.path === f.path && (x.exact === f.exact || x.moved === f.moved))).map(f => f.path);
      const there = (await history.trees(root, [squash.commit])).has(squash.commit);
      note(squash.package, c, there ? squash.commit : null, there ? other.length ? await countsOf(root, squash.commit, sha, other) : [] : other.map(path => ({ path, added: null, removed: null })));
      bring(squash.package, [c]);
      continue;
    }
    const held = c.files.filter(f => places.has(f)), touched = new Map();
    if (!held.length) continue;
    for (const f of c.files) places.add(f); // Such a commit can also move a file, and its lines keep their writer.
    const texts = await patches(root, from, sha, held), wrote = [];
    for (let i = 0; i < held.length; i += AT_ONCE) wrote.push(...await Promise.all(held.slice(i, i + AT_ONCE).map((f, n) => writers(root, from, f, texts[i + n]))));
    for (const [i, file] of held.entries()) for (const writer of new Set(wrote[i])) for (const [name, list] of brought) if (list.has(writer)) touched.set(name, new Set([...touched.get(name) ?? [], file]));
    for (const [name, files] of touched) note(name, c, from, await countsOf(root, from, sha, [...files]));
  }
  return found;
}

module.exports = { changes };
