'use strict';
// The current description of a project, docs/behaviour/<area>.md, and the specification of a change, the text that the "source" of a
// package names (Spec 03, sections 3.7 and 7; R3-10, R3-33). Both consist of sentences with the label of their source. What a change adds,
// changes and removes is compared with the description, so that both become valid with the same merge.
const { LABELS, headsOf, outline, plain } = require('./product-plan.js');
const { unsourced } = require('./product-plan-check.js');
const documents = require('./documents.js');

const FOLDER = 'docs/behaviour', KINDS = ['added', 'changed', 'removed'], AREA = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u, LABEL = /\s*\(([^()]*)\)\s*\.?\s*$/;
const folderOf = profile => profile.behaviour ?? FOLDER, areaFile = (profile, area) => `${folderOf(profile)}/${area}.md`;
const areasIn = (profile, files) => files.flatMap(f => f.startsWith(`${folderOf(profile)}/`) && /^[^/]+\.md$/i.test(f.slice(folderOf(profile).length + 1)) ? [f.slice(folderOf(profile).length + 1, -3)] : []).sort();

// Two sentences are the same if only spaces, marks of emphasis or the full stop at the end differ.
const bare = text => plain(text).replace(/\.$/, '').trim();

// The entries of lists: [{ line, text, label }]. A label is the last bracket, if its first word is one: "(agreed: Ana, 12 May)".
function sentences(lines) {
  const found = [];
  let open = null;
  for (const l of lines) {
    const entry = !l.code && /^\s*[-*+]\s+(\S.*)$/.exec(l.text);
    if (entry) found.push(open = { line: l.n, raw: entry[1] });
    else if (open && !l.code && /^\s+\S/.test(l.text)) open.raw += ` ${l.text.trim()}`; else open = null;
  }
  return found.map(({ line, raw }) => {
    const said = LABEL.exec(raw)?.[1], label = said === undefined ? undefined : LABELS.find(x => x === said.trim().toLowerCase().split(/[\s:,;]/)[0]);
    return { line, text: bare(label ? raw.replace(LABEL, '') : raw), label: label ?? null };
  });
}

// What an area says now: { sentences, faults }
function readArea(text, file) {
  const list = sentences(outline(text));
  return { sentences: list, faults: list.filter(s => !s.label).map(s => ({ path: `${file}:${s.line}`, message: `"${s.text}" has no source label (${LABELS.join(', ')})` })) };
}

const slug = title => title.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
// "docs/changes/loans.md#longer" → { file, anchor }, or null if a source names no Markdown file of the project.
function placeOf(source) {
  const [, file, anchor] = /^([^\s#]+\.md)(?:#(\S+))?$/i.exec(source?.trim() ?? '') ?? [];
  return !file || /^[a-z][a-z0-9+.-]+:/i.test(file) || file.startsWith('/') || file.split('/').includes('..') ? null : { file: file.replace(/^\.\//, ''), anchor: anchor ?? null };
}

// The specification of a change: { areas: Map area → { added, changed, removed }, open, faults }, or null if the text, or the part that
// the anchor names, has none of the three headings. Then it is a source of another kind, and nothing is said about it.
function readChange(text, file, anchor = null) {
  const lines = outline(text), heads = headsOf(lines), faults = [], fault = (line, message) => faults.push({ path: `${file}:${line}`, message });
  const endOf = h => heads.find(x => x.at > h.at && x.level <= h.level)?.at ?? lines.length;
  const part = anchor === null ? null : heads.find(h => slug(lines[h.at].text.replace(/^#+|#+\s*$/g, '')) === decode(anchor));
  if (anchor !== null && !part) return { areas: new Map(), open: [], faults: [{ path: file, message: `has no heading for "#${anchor}"` }] };
  const from = part ? part.at : 0, to = part ? endOf(part) : lines.length, inside = heads.filter(h => h.at >= from && h.at < to), kinds = inside.filter(h => KINDS.includes(h.title.toLowerCase()));
  if (!kinds.length) return null;

  const areas = new Map(), open = [], own = new Set();
  const labelled = s => {
    if (!s.label) fault(s.line, `"${s.text}" has no source label (${LABELS.join(', ')})`);
    if (s.label === 'replaced') fault(s.line, `"${s.text}" is replaced, so it cannot be built any more`);
    if (s.label === 'open') open.push({ path: `${file}:${s.line}`, text: s.text });
  };
  for (const kind of kinds) {
    const end = endOf(kind), name = kind.title.toLowerCase(), below = inside.filter(h => h.at > kind.at && h.at < end && h.level === kind.level + 1);
    for (const s of sentences(lines.slice(kind.at + 1, below[0]?.at ?? end))) { own.add(s.line); fault(s.line, `"${s.text}" stands under no area. Write a heading with the name of the area above it`); }
    for (const h of below) {
      const list = sentences(lines.slice(h.at + 1, Math.min(end, endOf(h))));
      for (const s of list) own.add(s.line);
      if (!AREA.test(h.title)) { fault(h.line, `"${h.title}" cannot be the name of an area: it is the name of its file, without .md`); continue; }
      if (!areas.has(h.title)) areas.set(h.title, { added: [], changed: [], removed: [] });
      const into = areas.get(h.title)[name];
      if (name !== 'changed') { for (const s of list) { labelled(s); into.push(s); } }
      else for (let i = 0; i < list.length; i++) {
        const before = /^Before:\s*(\S.*)$/i.exec(list[i].text)?.[1], now = /^Now:\s*(\S.*)$/i.exec(list[i + 1]?.text ?? '')?.[1];
        if (!before || !now) { fault(list[i].line, `"${list[i].text}": a changed sentence needs two entries, "Before: …" and right after it "Now: …"`); continue; }
        labelled(list[++i]);
        if (before === now) fault(list[i].line, `"${now}" is the same before and after`);
        into.push({ line: list[i].line, before, text: now, label: list[i].label });
      }
    }
  }
  // The label of a sentence says where its numbers come from. Every other number says it in its line.
  let entry = false;
  for (const l of lines.slice(from, to)) {
    entry = own.has(l.n) || (entry && /^\s+\S/.test(l.text));
    if (entry || l.code || /^\s*#/.test(l.text)) continue;
    const number = unsourced(l.text);
    if (number) fault(l.n, `the number ${number} has no source and is not marked as a proposal or open`);
  }
  if (![...areas.values()].some(a => KINDS.some(k => a[k].length)) && !faults.length) fault(kinds[0].line, 'the specification names no sentence that is added, changed or removed');
  return { areas, open, faults };
}
function decode(anchor) { try { return decodeURIComponent(anchor).toLowerCase(); } catch { return anchor.toLowerCase(); } }

// The description after a change. `now`: Map area → list of sentences, as texts; an area without a file is not in it.
// → { after, faults }. In an area without a file nothing can be said about what was there before: it gets its file with this change.
function apply(now, change, file) {
  const after = new Map(now), faults = [], fault = (s, message) => faults.push({ path: `${file}:${s.line}`, message });
  for (const [area, { added, changed, removed }] of change.areas) {
    const known = now.has(area), list = [...now.get(area) ?? []], drop = (s, text) => { const i = list.indexOf(text); if (i >= 0) return i; if (known) fault(s, `the description of "${area}" does not say "${text}"`); return -1; };
    for (const s of removed) { const i = drop(s, s.text); if (i >= 0) list.splice(i, 1); }
    for (const s of changed) { const i = drop(s, s.before); if (i >= 0) list[i] = s.text; else list.push(s.text); }
    for (const s of added) if (list.includes(s.text)) fault(s, `the description of "${area}" says "${s.text}" already`); else list.push(s.text);
    after.set(area, list);
  }
  return { after, faults };
}

// Descriptions at one place (objectives.atCommit or inWorktree): Map area → list of texts
async function described(view, profile) {
  const areas = areasIn(profile, view.files), texts = await view.read(areas.map(a => areaFile(profile, a)));
  return new Map(areas.map(a => [a, readArea(texts.get(areaFile(profile, a)), a).sentences.map(s => s.text)]));
}

// What the description does not say yet, although the change is built, and what it still says although it is no longer true.
function missing(change, now, profile) {
  const found = [], said = (area, text) => (now.get(area) ?? []).includes(text), add = (area, message) => found.push({ file: areaFile(profile, area), message });
  for (const [area, { added, changed, removed }] of change.areas) {
    const next = [...added, ...changed].map(s => s.text);
    for (const text of next) if (!said(area, text)) add(area, `does not say "${text}"`);
    for (const text of [...changed.map(s => s.before), ...removed.map(s => s.text)]) if (said(area, text) && !next.includes(text)) add(area, `still says "${text}"`);
  }
  return found;
}

// --- In the final check ---

const sourcesOf = files => files.flatMap(([name, file]) => { const at = placeOf(file?.source); return at ? [{ name, ...at }] : []; });

// The check of a commit that builds packages with a specification. `files`: [[name, package or null]], `tree`: the names of all files there.
function checks(profile, { commit }, files, tree) {
  const there = new Set(tree), sources = sourcesOf(files).filter(s => there.has(s.file));
  if (!sources.length) return [];
  return [{
    id: 'wz.behaviour', purpose: 'documented', stage: 'full', needs: [],
    async work({ root, log }) {
      const { atCommit } = require('./objectives.js'), view = await atCommit(root, commit, 'this commit'), texts = await view.read(sources.map(s => s.file)), now = await described(view, profile), fresh = [];
      let count = 0;
      for (const s of sources) {
        const change = readChange(texts.get(s.file), s.file, s.anchor);
        if (!change) continue;
        count++;
        fresh.push(...change.faults.map(f => ({ file: f.path, message: f.message })), ...missing(change, now, profile));
        const areas = [...change.areas.keys()].filter(a => now.has(a)).map(a => areaFile(profile, a)), read = await view.read(areas);
        for (const f of areas) fresh.push(...readArea(read.get(f), f).faults.map(x => ({ file: x.path, message: x.message })));
      }
      return documents.conclude(log, { fresh, old: [], good: count ? 'the description says what the specification says' : 'the source names no change of behaviour' });
    },
  }];
}

module.exports = { FOLDER, folderOf, areaFile, areasIn, bare, sentences, readArea, readChange, placeOf, apply, described, missing, checks };
