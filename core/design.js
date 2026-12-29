'use strict';
// A design as a decision record (R3-11, R3-28 to R3-32, R3-50): options, the simplest among them, the way back, and how the decision is kept.
// One line, "Brings", says which delicate things the design adds. What has to be answered for each stands in schema/defaults.json. Code sees
// that every answer became a criterion or a risk for the owner; whether the line is true and the answers are good, a reviewer judges.
const { matches } = require('./paths.js');
const { optionsOf } = require('./qualities.js');
const { column, headsOf, outline, plain, section, tablesOf } = require('./product-plan.js');
const { design: { brings: BRINGS, failures: FAILURES, attempts: ATTEMPTS, sensitive: SENSITIVE } } = require('../schema/defaults.json');

const THREATS = 'THREAT-MODEL.md', LONGEST = 60, BACK = ['trivial', 'moderate', 'hard', 'very hard'], NOTHING = 'nothing';
const PARTS = [['Worth protecting', /^worth protecting$/i], ['Who may attack', /^who may attack$/i], ['Where outside data enters', /^where outside data enters$/i], ['Accepted risks', /^accepted risks$/i]];
const FIELDS = ['simplest', 'chosen', 'given up', 'reversibility', 'way back', 'expected', 'look again', 'kept by', 'paths', 'brings', 'for', 'scored examples', 'topic', 'status', 'replaces'];
const EMPTY = /^(?:[–—-]|<.*>)?$/, key = text => plain(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), words = text => key(text).split(' ').filter(Boolean).length;
const list = text => text.split(',').map(x => x.replace(/`/g, '').replace(/\.$/, '').trim()).filter(Boolean);

// The lines "Name: text" of a record, outside of code and tables: { name: { line, text } }. The first one of a name counts. If nothing
// stands behind the name, the list right below it is the text, such as the steps of a way back.
// Names of files are read as they are written: the stars of "src/**" are no bold text, and a link keeps its target.
const WRITTEN = ['paths', 'replaces'], asWritten = text => text.replace(/^.*?\b(?:paths|replaces)\b\W*?:(?:[*_]+(?=\s|$))?/i, '').replace(/\\([*_])/g, '$1').trim();
const fieldAt = l => { const m = l && !l.code && !/^\s*\|/.test(l.text) && /^\W*([\p{L} ]+?)\W*:\s*(.*)$/u.exec(plain(l.text)), name = m && m[1].toLowerCase(); return FIELDS.includes(name) ? { name, text: WRITTEN.includes(name) ? asWritten(l.text) : m[2].replace(/^\*+/, '').trim(), written: l.text } : null; };
function fieldsOf(lines) {
  const found = {}, step = l => l && !l.code && !fieldAt(l) && /^\s*(?:[-*]|\d+[.)])\s+(\S.*)$/.exec(l.text)?.[1];
  lines.forEach((l, i) => {
    const f = fieldAt(l);
    if (!f || found[f.name]) return;
    let { text } = f;
    if (!text) { const steps = []; for (let n = lines[i + 1]?.text.trim() ? i + 1 : i + 2; step(lines[n]); n++) steps.push(WRITTEN.includes(f.name) ? step(lines[n]) : plain(step(lines[n]))); text = steps.join(', '); }
    if (!EMPTY.test(text)) found[f.name] = { line: l.n, text, ...(f.name === 'kept by' && { written: f.written }) };
  });
  return found;
}
// "fails: the disk is full" and "A forged message" name the question they answer.
const asked = (cell, question) => [cell, /^[^:,;(–—]*/.exec(cell)[0]].some(t => key(t).replace(/^(?:an?|the|it) /, '') === question);

// How a decision is kept: { checks } or { review: reason }, or null if neither is said. Several checks may keep one decision, and a remark may
// follow behind a full stop or in brackets. Anything else behind a check could limit it ("check:unit, but not for pages"), so it is refused.
const NAMED = /`?check:([a-z0-9][a-z0-9.-]*[a-z0-9]|[a-z0-9])`?/, SEVERAL = new RegExp(`^${NAMED.source}(?:(?:\\s*[,;+&]\\s*(?:and\\s+)?|\\s+and\\s+)${NAMED.source})*(?=\\.?$|\\.\\s|\\s*\\()`);
function keptBy(text = '') {
  const checks = SEVERAL.exec(text)?.[0].match(new RegExp(NAMED, 'g')).map(c => NAMED.exec(c)[1]), reason = /^by review only\b[\s,:–-]*(?:because\b)?\s*(.*)$/i.exec(text)?.[1];
  return checks ? { checks: [...new Set(checks)] } : reason !== undefined && words(reason) >= 3 ? { review: reason } : null;
}

function read(text) {
  const lines = outline(text), fields = fieldsOf(lines), tables = tablesOf(lines);
  // The files may stand behind the reason, on the same line.
  const how = fields['kept by'], [, reason, paths] = /^(by review only\b.*?)[\s.,;(]*\bpaths:\s*(\S.*?)\)?$/i.exec(how?.text ?? '') ?? [];
  if (paths && !fields.paths) { how.text = reason; fields.paths = { line: how.line, text: asWritten(how.written.slice(how.written.search(/\bpaths:/i))).replace(/\)$/, '') }; }
  const table = first => { const t = tables.find(x => first.test(x.head[0])); return t && { at: lines[t.at].n, becomes: column(t, /^becomes$/i), notices: column(t, /^who notices$/i), rows: t.rows.map(r => ({ line: r.line, cells: r.cells.map(plain) })).filter(r => !EMPTY.test(r.cells[0] ?? '')) }; };
  return { fields, brings: fields.brings ? list(fields.brings.text).map(b => b.toLowerCase()) : null, kept: keptBy(fields['kept by']?.text), misuse: table(/^misuse/i), attempts: table(/^(?:forbidden )?attempts?$/i), failures: table(/^failures?$/i) };
}

// `about`: { options, at } of core/qualities.js, `profile`, `works`: Map name → acceptance list of the contract or package, all as they lie here.
// → { faults, notes }, each { path, message }.
function judge(record, { options, at }, { profile, works }, file) {
  const { fields, brings, kept } = record, faults = [], notes = [], fault = (line, message) => faults.push({ path: `${file}:${line}`, message }), need = (name, form) => { if (!fields[name]) fault(at, `does not say "${form}"`); return fields[name]; };

  // The options and the way back (R3-11)
  if (options.length < 2) fault(at, 'names fewer than two options');
  const simplest = need('simplest', 'Simplest: <option>');
  const meant = simplest && optionsOf(options, simplest.text).length;
  if (simplest && meant !== 1) fault(simplest.line, `"${simplest.text}" is called the simplest, and ${meant ? 'fits more than one' : 'is none'} of the options`);
  need('given up', 'Given up: …');
  const back = need('reversibility', `Reversibility: ${BACK.join(' | ')}`);
  if (back && !BACK.some(b => key(/^[^(.,;:–—]*/.exec(back.text)[0]) === b)) fault(back.line, `the reversibility "${back.text}" is none of: ${BACK.join(', ')}`);
  need('way back', 'Way back: …'); need('expected', 'Expected: <result, and how it is seen>'); need('look again', 'Look again: <when, or if what happens>');

  // How it is kept (R3-31)
  const how = need('kept by', 'Kept by: check:<id>, or "by review only, because …"');
  if (how && !kept) fault(how.line, 'must name "check:<id>", or "by review only, because …" with the reason');
  if (kept?.review && !fields.paths) fault(how.line, 'is kept by review only and does not say for which files ("Paths: src/data/**, …")');
  const known = id => profile.checks.find(c => c.id === id);
  for (const id of kept?.checks ?? []) if (!known(id)) fault(how.line, `is kept by "check:${id}", which the profile does not have`);
  // A file that a check names holds the rule, or the examples with their pass mark. Whoever may change it unseen changes the decision.
  const protect = (c, line, what) => {
    for (const w of c.run.slice(1).filter(w => /[./]/.test(w) && !/^(?:-|wz:)/.test(w))) {
      const held = `${c.cwd === '.' ? '' : `${c.cwd}/`}${w.replace(/^\.\//, '')}`;
      if (/\.[a-z0-9]+$/i.test(held) && !profile.classes.protected.some(p => matches(p, held))) notes.push({ path: `${file}:${line}`, message: `${held} holds ${what} of check:${c.id} and is not under classes.protected` });
    }
  };
  for (const c of (kept?.checks ?? []).map(known).filter(Boolean)) protect(c, how.line, 'the rule');

  // What it brings, and what follows from that
  if (!brings) { fault(at, `does not say what it brings ("Brings: ${NOTHING}", or some of: ${Object.keys(BRINGS).join(', ')})`); return { faults, notes }; }
  const unknown = brings.filter(b => b !== NOTHING && !Object.hasOwn(BRINGS, b)), real = brings.filter(b => Object.hasOwn(BRINGS, b)), asks = new Set(real.flatMap(b => BRINGS[b]));
  for (const b of unknown) fault(fields.brings.line, `"${b}" is not known under Brings. Known: ${NOTHING}, ${Object.keys(BRINGS).join(', ')}`);
  if (real.length && brings.includes(NOTHING)) fault(fields.brings.line, `brings "${NOTHING}" and something else`);
  if (!asks.size) return { faults, notes };
  const work = need('for', 'For: <objective or package>, whose criteria the answers become'), criteria = work && works.get(work.text.replace(/`/g, '').replace(/\.$/, ''));
  if (work && !criteria) fault(work.line, `"${work.text}" is no objective and no package here`);
  const why = kind => real.filter(b => BRINGS[b].includes(kind)).join(', ');

  // Each answer is a criterion, or a risk that the owner sees; a question that does not apply says why.
  function answers(kind, table, { form, may, wanted }) {
    if (!table) { fault(at, `brings ${why(kind)}, and has no table "${form}"`); return; }
    if (!table.rows.length) fault(table.at, `the table "${form}" is empty`);
    if (table.becomes < 0) { fault(table.at, `the table "${form}" has no column "Becomes"`); return; }
    for (const w of wanted ?? []) { const n = table.rows.filter(r => asked(r.cells[0], w)).length; if (n !== 1) fault(table.at, n ? `answers "${w}" ${n} times` : `does not answer "${w}"`); }
    for (const r of table.rows) {
      const cell = r.cells[table.becomes] ?? '', [, id] = /^criterion\s+`?([a-z0-9][a-z0-9.-]*)`?/i.exec(cell) ?? [], [, risk] = /^risk\s*:\s*(.+)$/i.exec(cell) ?? [], [, not] = /^does not apply\s*[:,]\s*(?:because\b)?\s*(.+)$/i.exec(cell) ?? [];
      if (id) { if (criteria && !criteria.some(c => c.id === id)) fault(r.line, `"${r.cells[0]}" becomes the criterion ${id}, which ${work.text} does not have`); }
      else if (not !== undefined && may) { if (words(not) < 3) fault(r.line, `"${r.cells[0]}" does not apply, and no reason is given`); continue; }
      else if (risk === undefined || words(risk) < 3) fault(r.line, `"${r.cells[0]}" becomes neither "criterion <id>" nor "risk: <what the owner accepts>"${may ? ' nor "does not apply: <why>"' : ''}`);
      if (table.notices >= 0 && EMPTY.test(r.cells[table.notices] ?? '')) fault(r.line, `"${r.cells[0]}" does not say who notices it, and where`);
    }
    if (kind === 'failures' && table.notices < 0) fault(table.at, `the table "${form}" has no column "Who notices"`);
  }
  if (asks.has('misuse')) answers('misuse', record.misuse, { form: 'Misuse | What stops it | Becomes' });
  if (asks.has('attempts')) answers('attempts', record.attempts, { form: 'Attempt | Expected | Becomes', may: true, wanted: ATTEMPTS });
  if (asks.has('failures')) answers('failures', record.failures, { form: 'Failure | What happens | Who notices | Becomes', may: true, wanted: FAILURES });
  if (asks.has('examples')) {
    const said = need('scored examples', 'Scored examples: check:<id>'), ids = said && keptBy(said.text)?.checks;
    if (said && !ids) fault(said.line, 'must name the check that scores the examples: "check:<id>"');
    for (const id of ids ?? []) {
      const scoring = known(id);
      if (!scoring) fault(said.line, `"check:${id}" scores the examples, and the profile does not have it`);
      else protect(scoring, said.line, 'the examples');
      if (criteria && !criteria.some(c => c.proof === `check:${id}`)) fault(said.line, `no criterion of ${work.text} is proven by check:${id}`);
    }
  }
  return { faults, notes };
}

// --- The threat model (R3-30) ---

const sensitive = profile => Object.entries(profile.facts).filter(([, v]) => SENSITIVE.includes(v)).map(([f, v]) => `${f} is ${v}`);
// Whether a design with these answers changes who could attack what.
const opens = record => (record.brings ?? []).some(b => BRINGS[b]?.some(k => k === 'misuse' || k === 'attempts'));

function readThreats(text, file = THREATS) {
  const lines = outline(text), part = { lines, heads: headsOf(lines) }, count = text.replace(/\s+$/, '').split('\n').length, faults = [], fault = (line, message) => faults.push({ path: `${file}:${line}`, message });
  if (count > LONGEST) fault(LONGEST + 1, `has ${count} lines, at most ${LONGEST}`);
  for (const [name, title] of PARTS) {
    const s = section(part, title);
    if (!s) fault(1, `has no heading "${name}"`); else if (!s.lines.some(l => l.text.trim())) fault(s.head.line, `says nothing under "${name}"`);
  }
  return { faults };
}

// The records of a tree that are kept by review only and concern one of these files: [{ file, reason }]
function forReview(texts, files) {
  return [...texts].flatMap(([file, text]) => {
    const { kept, fields } = read(text), patterns = fields.paths ? list(fields.paths.text) : [];
    return kept?.review && files.some(f => patterns.some(p => matches(p, f))) ? [{ file, reason: kept.review }] : [];
  });
}

module.exports = { THREATS, LONGEST, NOTHING, read, judge, sensitive, opens, readThreats, forReview };
