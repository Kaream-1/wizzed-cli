'use strict';
// Weakened tests (R2-13): tests that a change deletes or switches off, and limits that it lowers. Everything about languages and
// test tools is data: the profile (tests) and schema/defaults.json. A report asks for a reason; it is not a proof of bad work.
const fs = require('fs'), path = require('path');
const { hash } = require('crypto');
const { readObjects } = require('./git.js');
const { matches } = require('./paths.js');
const journeys = require('./journeys.js');

const defaults = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'defaults.json'), 'utf8')).tests;

const COMMENT = /^\s*(?:\/\/|#(?!\[)|\/?\*|--|<!--)/, LITERAL = /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/;
const NUMBER = /(?<![\w.^~=<>v-])\d+(?:\.\d+)?(?![\w.]*[.\w])/g, LAST_WORD = /([\p{L}_][\p{L}\w-]*)[^\p{L}\w]*$/u;
const plain = text => text.replace(/\s+/g, ' ').trim();
const lines = text => text.split(/\r?\n/);
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Takes away each pair of equal keys, and returns what is left of both lists. Text that only moved is a pair.
function apart(before, after, key) {
  const left = new Map();
  for (const x of after) left.set(key(x), [...left.get(key(x)) ?? [], x]);
  return [before.filter(x => !left.get(key(x))?.shift()), [...left.values()].flat()];
}

// The tests that a file declares: { file, text, body }. `body` stays the same if a test only gets another name.
function declared(file, text, patterns, markers) {
  const found = new Map();
  for (const pattern of patterns) for (const m of text.matchAll(new RegExp(pattern, 'gm'))) {
    const start = text.lastIndexOf('\n', m.index - 1) + 1, own = text.slice(start, m.index);
    if (COMMENT.test(own + m[0]) || found.has(m.index)) continue;
    // A test that is only switched off is not deleted: it is reported once, for its marker.
    const name = plain(markers.reduce((t, k) => k.startsWith('.') ? t.replace(k, k.slice(k.search(/\W*$/))) : t, m[0]));
    const nameless = LITERAL.test(name) ? name.replace(LITERAL, '') : name.replace(/\w+(\s*(?:\(.*)?)$/, '$1');
    const next = lines(text.slice(m.index + m[0].length)).slice(1).map(plain).filter(Boolean).slice(0, 2);
    found.set(m.index, { file, text: name, body: [nameless, ...next].join('\n') });
  }
  return [...found.values()];
}

// The lines that switch a test off: { file, text, key }. "exit(" does not hold the marker "xit(".
function switchedOff(file, text, markers) {
  const any = markers.map(k => new RegExp(`${/^\w/.test(k) ? '(?<![\\w.])' : ''}${escaped(k)}`));
  return lines(text).filter(l => !COMMENT.test(l) && any.some(k => k.test(l))).map(l => ({ file, text: plain(l), key: plain(l.replace(LITERAL, '')) }));
}

const limitsOf = text => lines(text).filter(l => !COMMENT.test(l)).map(l => l.replace(/[,;]\s*$/, '')).map(l => ({ text: plain(l), key: plain(l.replace(NUMBER, '#')), numbers: [...l.matchAll(NUMBER)].map(m => ({ value: +m[0], word: l.slice(0, m.index).match(LAST_WORD)?.[1] ?? '' })) })).filter(l => l.numbers.length);
function lowered(before, after, upper) {
  const [old, now] = apart(limitsOf(before), limitsOf(after), l => l.text), found = [];
  for (const l of old) {
    const i = now.findIndex(n => n.key === l.key);
    if (i < 0) { found.push(`"${l.text}" is gone`); continue; }
    const [n] = now.splice(i, 1);
    // A limit that says how much is allowed at most is weaker when it is higher.
    if (l.numbers.some(({ value, word }, k) => upper.some(u => word.toLowerCase().includes(u)) ? n.numbers[k].value > value : n.numbers[k].value < value)) found.push(`"${l.text}" is now "${n.text}"`);
  }
  return found;
}

const SAME = 0.5;
// Whether most lines of a file stand in another one.
function similar(a, b) {
  const all = lines(a).map(plain).filter(Boolean), other = new Set(lines(b).map(plain));
  return a === b || (all.length > 0 && all.filter(l => other.has(l)).length / all.length > SAME);
}

const some = list => list.length > 3 ? `${list.slice(0, 3).join(' | ')} and ${list.length - 3} more` : list.join(' | ');

// `files`: [{ path, before, after }], the changed files as text, null where there is none. Returns [{ key, kind, file, message }].
// The key depends only on what was weakened, so a reason stays valid when more commits follow.
function weakened(profile, files) {
  const { tests = {} } = profile;
  const usual = defaults(), among = patterns => p => patterns.some(x => matches(x, p)), found = [];
  const markers = [...usual.skipMarkers, ...tests.skipMarkers ?? []];
  const isTest = among(tests.paths ?? []), isLimit = among([...usual.limitFiles, ...tests.limitFiles ?? []]);
  const add = (kind, file, message, what) => found.push({ key: `${kind}-${hash('sha256', [file, ...what].join('\n')).slice(0, 12)}`, kind, file, message });

  const own = files.filter(f => isTest(f.path)), read = (side, look) => own.filter(f => f[side] !== null).flatMap(f => look(f.path, f[side]));
  const [moved, fresh] = apart(...['before', 'after'].map(s => read(s, (p, t) => declared(p, t, usual.declarations, markers))), d => d.text);
  const [gone] = apart(moved, fresh, d => d.body), added = own.filter(f => f.before === null && f.after !== null);
  for (const f of own.filter(x => x.before !== null)) {
    const lost = gone.filter(d => d.file === f.path).map(d => d.text), known = f.after === null && declared(f.path, f.before, usual.declarations, markers).length > 0;
    if (f.after === null) { if (known ? lost.length : !added.some(a => similar(f.before, a.after))) add('test_file_deleted', f.path, `${f.path} was deleted${known ? `, and with it: ${some(lost)}` : ''}`, lost); }
    else if (lost.length) add('test_deleted', f.path, `${f.path}: ${lost.length === 1 ? 'a test is' : `${lost.length} tests are`} gone: ${some(lost)}`, lost);
  }
  const [, off] = apart(...['before', 'after'].map(s => read(s, (p, t) => switchedOff(p, t, markers))), l => l.key);
  for (const f of own) {
    const here = off.filter(l => l.file === f.path).map(l => l.text);
    if (here.length) add('test_switched_off', f.path, `${f.path}: new on ${here.length === 1 ? 'a line' : `${here.length} lines`}, and it switches tests off: ${some(here)}`, here);
  }
  // The list of user journeys counts as a test (R3-36).
  for (const f of files.filter(x => journeys.isList(profile, x.path) && x.before !== null)) {
    if (f.after === null) { add('test_file_deleted', f.path, `${f.path} was deleted, and with it every user journey`, ['journeys']); continue; }
    for (const s of journeys.shortened(f.before, f.after)) add(s.kind, f.path, `${f.path}: ${s.message}`, s.what);
  }
  for (const f of files.filter(x => isLimit(x.path) && x.before !== null)) {
    const next = f.after ?? files.find(x => x.before === null && x.after !== null && isLimit(x.path) && similar(f.before, x.after))?.after;
    const list = next === undefined ? ['the file is gone'] : lowered(f.before, next, usual.upperLimits);
    if (list.length) add('limit_lowered', f.path, `${f.path}: ${some(list)}`, list);
  }
  return found;
}

// What a change weakens: up to `commit`, or without it up to the files of the worktree.
async function inChange(root, profile, { base, paths }, commit) {
  const usual = defaults(), wanted = [...profile.tests?.paths ?? [], ...usual.limitFiles, ...profile.tests?.limitFiles ?? [], journeys.fileOf(profile)];
  const list = paths.filter(p => wanted.some(x => matches(x, p)));
  const text = o => o?.type === 'blob' ? o.data.toString('utf8') : null;
  const here = p => { try { return fs.readFileSync(path.join(root, p), 'utf8'); } catch (e) { if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(e.code)) return null; throw e; } };
  const objects = await readObjects(root, [...list.map(p => `${base}:${p}`), ...(commit ? list.map(p => `${commit}:${p}`) : [])]);
  return weakened(profile, list.map((p, i) => ({ path: p, before: text(objects[i]), after: commit ? text(objects[list.length + i]) : here(p) })));
}

module.exports = { weakened, inChange };
