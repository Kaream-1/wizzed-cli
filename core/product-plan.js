'use strict';
// Reads the product plan of a project (Spec 03, section 3.12): plain Markdown with a few fixed tables. A table is known by its headings
// and an ID by its form, so the plan can lie elsewhere, have other file names and hold more columns. Whether the plan is right is told by
// product-plan-check.js, whether it counts by product-plan-approval.js.
const { isDeepStrictEqual } = require('util');
const objectives = require('./objectives.js');

const USUAL = { scope: 'docs/plan/scope', specification: 'docs/plan/specification', index: 'docs/plan/requirements.md', old: [] };
const LABELS = ['stated', 'agreed', 'implied', 'proposed', 'open', 'replaced']; // Where a requirement comes from (section 7.3).
const REQUIREMENT = /^[A-Z][A-Z\d]*-\d+$/, ITEM = /^S[A-Z\d]*-\d+$/, PACKAGE = /^[A-Z]+\d*\.\d+$/, DECISION = /^[A-Z]{1,3}\d+$/;

const placesOf = profile => ({ ...USUAL, ...profile.productPlan });
const plain = text => text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
const cellsOf = line => [...line.trim().replace(/^\|/, '').matchAll(/((?:`[^`]*`|\\.|[^|])*)\|/g)].map(m => m[1].trim());

// "R2-03 to 07; E1-01" → R2-03 … R2-07, E1-01. The letters come from the text, so names of scope items are left out by their S.
function idsIn(text) {
  const list = [];
  let last = null;
  for (const m of text.matchAll(/\b([A-Z][A-Z\d]*)-(\d+)(?:\s*to\s*(?:[A-Z][A-Z\d]*-)?(\d+))?|(?:,|;|or|and)\s*(\d{1,2})(?:\s*to\s*(\d{1,2}))?(?=\s*(?:,|or\b|and\b|\||\.|;|\)|$))/g)) {
    const from = m[1] ? m[2] : m[4], to = (m[1] ? m[3] : m[5]) || from;
    if (m[1]) last = m[1];
    if (last && !/^S[X\d]*$/.test(last)) for (let i = +from; i <= +to; i++) list.push(`${last}-${String(i).padStart(from.length, '0')}`);
  }
  return list;
}

// A text as lines with their numbers; `code` marks blocks of code. A table has the names of its columns and its rows.
function outline(text) {
  let fence = null;
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').map((line, i) => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1], inside = fence !== null || Boolean(mark);
    if (mark && fence === null) fence = mark; else if (mark && line.trim().startsWith(fence)) fence = null;
    return { n: i + 1, text: line, code: inside };
  });
  return lines;
}
function headsOf(lines) {
  return lines.flatMap((l, i) => { const m = !l.code && /^(#{1,6})\s+(?:(\d+(?:\.\d+)*)\.?\s+)?(.*?)\s*#*$/.exec(l.text); return m ? [{ at: i, line: l.n, level: m[1].length, number: m[2] ?? null, title: plain(m[3]) }] : []; });
}
function tablesOf(lines) {
  const found = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].code || !/^\s*\|/.test(lines[i].text) || !/^\s*\|[\s|:-]+\|\s*$/.test(lines[i + 1].text)) continue;
    const table = { at: i, head: cellsOf(lines[i].text).map(plain), rows: [] };
    for (i += 2; i < lines.length && /^\s*\|/.test(lines[i].text); i++) table.rows.push({ line: lines[i].n, cells: cellsOf(lines[i].text) });
    found.push(table);
  }
  return found;
}

const part = (role, side, phase, file, lines) => ({ role, side, phase, file, lines, heads: headsOf(lines), tables: tablesOf(lines) });
// The lines below a heading, up to the next one of the same or a higher level; null if there is no such heading.
function section(p, title) {
  const i = p.heads.findIndex(h => title.test(h.title));
  if (i < 0) return null;
  const end = p.heads.slice(i + 1).find(h => h.level <= p.heads[i].level);
  return { head: p.heads[i], lines: p.lines.slice(p.heads[i].at + 1, end?.at) };
}
const under = (p, title) => { const s = section(p, title); return s ? p.tables.filter(t => t.at > s.head.at && t.at <= s.head.at + s.lines.length) : []; };

// One file becomes one part, or several if it holds phases as headings: the small form, for one or two phases.
function partsOf(side, file, text) {
  const lines = outline(text), named = /phase-(\d+)/i.exec(file.split('/').at(-1)), rest = side === 'scope' ? 'index' : 'architecture';
  if (named) return [part('phase', side, +named[1], file, lines)];
  const heads = headsOf(lines), starts = heads.filter(h => h.level <= 2 && /^Phase \d+\b/i.test(h.title));
  if (!starts.length) return [part(new RegExp(rest, 'i').test(file.split('/').at(-1)) || /^#/.test(side) ? rest : 'other', side, null, file, lines)];
  const found = [], outside = [];
  let from = 0;
  for (const s of starts) {
    const end = heads.find(h => h.at > s.at && h.level <= s.level)?.at ?? lines.length;
    outside.push(...lines.slice(from, s.at));
    found.push(part('phase', side, +/\d+/.exec(s.title)[0], file, lines.slice(s.at, end)));
    from = end;
  }
  return [part(rest, side, null, file, [...outside, ...lines.slice(from)]), ...found];
}

const column = (t, words) => t.head.findIndex(h => words.test(h));
function rowsOf(parts, fits, make) {
  return parts.flatMap(p => p.tables.filter(fits).flatMap(t => t.rows.flatMap(r => { const x = make(t, plain(r.cells[0] ?? ''), r.cells, p); return x ? [{ ...x, phase: p.phase, part: p, line: r.line }] : []; })));
}
// What an owner's decision or its row says that waits for it.
const waiting = text => ({ requirements: idsIn(text), packages: [...text.matchAll(/\b[A-Z]+\d*\.\d+\b/g)].map(m => m[0]).filter(x => PACKAGE.test(x)), phases: [...text.matchAll(/\bPhase (\d+)/g)].map(m => +m[1]), words: plain(text).replace(/^[–-]$/, '') });

// `texts`: [{ side: 'scope' | 'specification', file, text }]
function parse(texts) {
  const parts = texts.flatMap(({ side, file, text }) => partsOf(side, file, text)), spec = parts.filter(p => p.side === 'specification'), scope = parts.filter(p => p.side === 'scope');
  const isRequirements = t => /^(ID|#|No\.?)$/i.test(t.head[0]) && column(t, /^requirements?$/i) > 0;
  const requirements = rowsOf(spec, isRequirements, (t, id, c) => {
    if (!REQUIREMENT.test(id) || ITEM.test(id)) return null;
    const cell = words => { const i = column(t, words); return i < 0 ? undefined : c[i] ?? ''; };
    return { id, items: [...(cell(/^scope/i) ?? '').matchAll(/\bS[A-Z\d]*-\d+\b/g)].map(m => m[0]), text: cell(/^requirements?$/i), source: cell(/^(source|label)/i), test: cell(/^tests?$/i) ?? '' };
  });
  const items = rowsOf(scope, () => true, (t, id, c, p) => ITEM.test(id) && p.role !== 'index' ? { id, text: c.slice(1).join(' | ') } : null);
  const packages = rowsOf(spec, t => /^package$/i.test(t.head[0]) && column(t, /^needs$/i) > 0, (t, id, c) => {
    if (!PACKAGE.test(id)) return null;
    const step = column(t, /^step$/i), size = column(t, /^size$/i);
    return { id, stepped: step > 0, step: /^[1-9]\d*$/.test(c[step]) ? +c[step] : 0, cell: c[column(t, /^needs$/i)], size: c[size] ?? '', text: c[Math.max(size, column(t, /^needs$/i)) + 1] ?? '', requirements: idsIn(c.at(-1)) };
  });
  const index = scope.filter(p => p.role === 'index'), architecture = spec.filter(p => p.role === 'architecture');
  const from = (list, title, make) => list.flatMap(p => under(p, title).flatMap(t => t.rows.flatMap(r => { const x = make(plain(r.cells[0] ?? ''), r.cells); return x ? [{ ...x, part: p, line: r.line }] : []; })));
  const decisions = from(index, /\bdecisions?\b/i, (id, c) => DECISION.test(id) ? { id, text: plain(c.slice(1, -1).join(' ')), decided: /\bDecided on\b/i.test(c.slice(1).join(' ')), waits: waiting(c.at(-1)) } : null);
  const assumptions = from(architecture, /\bassumptions?\b/i, (id, c) => DECISION.test(id) ? { id, text: plain(c[1] ?? ''), wrong: /\bWrong on\b/i.test(c.slice(1).join(' ')) } : null);
  const proposed = from(index, /^proposed changes/i, (id, c) => id && !/^[–-]$/.test(id) ? { id, what: plain(c[1] ?? ''), why: plain(c[2] ?? ''), effect: plain(c[3] ?? '') } : null);
  const phases = new Map();
  for (const p of parts) if (p.role === 'phase') { if (!phases.has(p.phase)) phases.set(p.phase, { scope: [], specification: [] }); phases.get(p.phase)[p.side].push(p); }
  return { parts, phases: new Map([...phases].sort((a, b) => a[0] - b[0])), requirements, items, packages, decisions, assumptions, proposed, labelled: requirements.some(r => r.source !== undefined) };
}

const markdown = f => /\.md$/i.test(f);
// The files of one side: a folder, one file, or the usual name with .md behind it.
const filesOf = (view, place) => { const inside = view.files.filter(f => f.startsWith(`${place}/`) && markdown(f)).sort(); return inside.length ? inside : view.files.filter(f => f === place || f === `${place}.md`); };

// The plan at one place (objectives.atCommit or inWorktree): { …the plan, places, view, texts, indexText }, or null if there is none.
async function read(view, profile) {
  const places = placesOf(profile), sides = ['scope', 'specification'].flatMap(side => filesOf(view, places[side]).filter(f => f !== places.index).map(file => ({ side, file })));
  if (!sides.length) return null;
  const texts = await view.read([...new Set([...sides.map(s => s.file), ...(view.files.includes(places.index) ? [places.index] : [])])]);
  return { ...parse(sides.map(s => ({ ...s, text: texts.get(s.file) }))), places, view, texts, indexText: texts.get(places.index) ?? null };
}

// The plans at several commits, each at the places that the present profile names: a list with null where there is none.
const readAt = (root, commits, profile) => Promise.all(commits.map(async c => read(await objectives.atCommit(root, c, c.slice(0, 12)), profile)));

// --- The index of requirements ---

const MARK = '**Written by `wz plan --index`. Do not edit it by hand, and do not build from it:** the text is shortened.', LIMIT = 170;
// The first sentence, cut at a word if it is long.
function short(cell) {
  let t = cell.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '').trim();
  const end = t.search(/[.!?] (?=[A-Z`"])/);
  if (end > 25) t = t.slice(0, end + 1);
  if (t.length > LIMIT) {
    t = t.slice(0, LIMIT).replace(/\s+\S*$/, '');
    if ((t.match(/`/g) || []).length % 2) t = t.slice(0, t.lastIndexOf('`')).trimEnd();
    t += ' …';
  }
  return t.replace(/\.$/, '');
}
// ID → [text, scope items, packages], what an index has to say about a requirement.
const facts = plan => new Map(plan.requirements.map(r => [r.id, [short(r.text), r.items.join(', '), plan.packages.filter(p => p.requirements.includes(r.id)).map(p => p.id).join(', ')]]));
function writeIndex(plan) {
  const all = facts(plan), groups = Map.groupBy(plan.requirements, r => r.part);
  const body = [...groups].flatMap(([p, list]) => ['', `## ${p.phase === null ? p.heads[0]?.title ?? p.file : `Phase ${p.phase}`}`, '', '| ID | Requirement, shortened | Phase | Scope item | Work package |', '|---|---|---|---|---|',
    ...list.map(r => { const [text, items, packages] = all.get(r.id); return `| ${r.id} | ${text} | ${r.phase ?? '–'} | ${items} | ${packages} |`; })]);
  return ['# Index of requirements', '', MARK, '', `${plan.requirements.length} requirements. The number in an ID says where a requirement was first written, not its phase.`, ...body, ''].join('\n');
}
// What is wrong with the index that is there. Another program may write it, so its rows are compared and not its other text.
function indexFaults(plan) {
  if (plan.indexText === null) return [`there is no ${plan.places.index}`];
  const all = facts(plan), seen = new Map();
  for (const t of tablesOf(outline(plan.indexText))) for (const { cells } of t.rows) if (all.has(cells[0]) || (REQUIREMENT.test(cells[0]) && cells.length === 5)) seen.set(cells[0], [cells[1], cells.at(-2), cells.at(-1)]);
  const wrong = [...all].filter(([id, said]) => !isDeepStrictEqual(seen.get(id), said)).map(([id]) => id), gone = [...seen.keys()].filter(id => !all.has(id)), listed = [...wrong, ...gone];
  return listed.length ? [`${plan.places.index} is out of date: ${listed.slice(0, 5).join(', ')}${listed.length > 5 ? ` and ${listed.length - 5} more` : ''}`] : [];
}

module.exports = { USUAL, LABELS, MARK, REQUIREMENT, placesOf, plain, cellsOf, idsIn, outline, headsOf, tablesOf, section, under, column, parse, read, readAt, writeIndex, indexFaults };
