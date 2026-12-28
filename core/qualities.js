'use strict';
// What a product must be especially good at (R3-53): at most three qualities, each with a number or a proof, and one that may be weaker.
// The product plan names them under "Strengths", a contract in "qualities". A record that compares options says which of them each option
// helps or harms, so code sees a choice that breaks one without a reason. Whether they are the right ones, only a person can say.
const { covers } = require('./patterns.js');
const { column, headsOf, outline, plain, section, tablesOf } = require('./product-plan.js');

const STRONG = 3, STRENGTHS = /^(?:strengths|.*\bespecially good at\b.*)$/i, WEAKER = /^\W*(?:may be weaker|weaker)\W*:\s*(.*)$/i;
const PROOF = /\d|\bcheck:[a-z0-9]|\b(?:session|owner)\b/i, EMPTY = /^(?:[–—-]|<.*>)?$/;
const key = text => plain(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const names = (cell, quality) => ` ${key(cell)} `.includes(` ${key(quality)} `);
const line = (lines, word) => { for (const l of lines) { const m = !l.code && word.exec(plain(l.text)); if (m) return { line: l.n, text: m[1].trim() }; } return null; };

// Of a product plan: { strong: [{ what, proof }], weaker, faults, place }, or null if it has no such table.
function ofPlan(plan) {
  for (const p of plan?.parts ?? []) {
    const s = p.side === 'scope' && p.role !== 'phase' && section(p, STRENGTHS);
    if (!s) continue;
    const table = tablesOf(s.lines).find(t => column(t, /\b(?:proof|number)\b/i) > 0);
    if (!table) return null;
    const faults = [], fault = (n, message) => faults.push({ where: `${p.file}:${n}`, message }), proof = column(table, /\b(?:proof|number)\b/i);
    const strong = table.rows.map(r => ({ what: plain(r.cells[0] ?? ''), proof: plain(r.cells[proof] ?? ''), line: r.line })).filter(x => !EMPTY.test(x.what));
    if (!strong.length) fault(s.head.line, 'names nothing that the product must be especially good at');
    if (strong.length > STRONG) fault(strong[STRONG].line, `names ${strong.length} strengths, at most ${STRONG} can be strong`);
    for (const x of strong) if (!PROOF.test(x.proof)) fault(x.line, `"${x.what}" has neither a number nor a proof (check:<id>, session or owner)`);
    const weaker = line(s.lines, WEAKER);
    if (!weaker || EMPTY.test(weaker.text)) fault(s.head.line, 'does not say what may be weaker for it ("May be weaker: …")');
    return { strong: strong.map(({ what, proof }) => ({ what, proof })), weaker: weaker?.text ?? '', faults, place: `${p.file}:${s.head.line}` };
  }
  return null;
}

// Components that a contract brings: one that the target branch does not know, or where no file lies yet. A contract for them names its qualities.
function newComponents(contract, { here, profile, files }) {
  const under = c => c.path === '.' ? '**' : `${c.path}/**`, fresh = c => !profile.components.some(x => x.id === c.id) || (c.path !== '.' && !files.some(f => f.startsWith(`${c.path}/`)));
  return here.components.filter(c => fresh(c) && contract.mandate.paths.some(p => covers([under(c)], p) || covers([p], under(c)))).map(c => c.id);
}

// The comparison of options in a record: { options: [{ option, helps, harms, line }], chosen, accepted }, or null if the text holds none.
function readRecord(text) {
  const lines = outline(text), table = tablesOf(lines).find(t => /^options?$/i.test(t.head[0]) && column(t, /^helps$/i) > 0 && column(t, /^harms$/i) > 0);
  if (!table) return null;
  const helps = column(table, /^helps$/i), harms = column(table, /^harms$/i), cell = (r, i) => { const c = plain(r.cells[i] ?? ''); return EMPTY.test(c) ? '' : c; };
  const accepted = lines.flatMap(l => { const m = !l.code && /^\W*accepted\W*:\s*(.+)$/i.exec(plain(l.text)); return m ? [m[1]] : []; });
  return { options: table.rows.map(r => ({ option: cell(r, 0), helps: cell(r, helps), harms: cell(r, harms), line: r.line })), at: lines[table.at].n, chosen: line(lines, /^\W*chosen\W*:\s*(.*)$/i), accepted, titled: headsOf(lines).length > 0 };
}

// The options that a line such as "Chosen: …" can mean. The whole name counts first. Otherwise the letter ("B" for "B. A store of its own",
// also with a reason behind it) and the beginning of the name. More than one is as unclear as none, and the caller refuses both.
const letterOf = text => /^\W*([a-z]|\d{1,2})\s*(?:[.:,;()–—-]|$)/iu.exec(plain(text))?.[1].toLowerCase();
function optionsOf(options, text) {
  const said = key(text), exact = options.filter(o => key(o.option) === said);
  if (exact.length || !said) return exact;
  const letter = letterOf(text), starts = (long, short) => short.length > 2 && `${long} `.startsWith(`${short} `), rest = letter ? said.slice(letter.length + 1) : '';
  return options.filter(o => {
    const name = key(o.option), own = letterOf(o.option), bare = own ? name.slice(own.length + 1) : name;
    if (starts(name, said) || starts(said, name) || (bare && (starts(said, bare) || starts(rest, bare)))) return true;
    // "B a store, which …" for "B: A store of its own": the letter and the word after it.
    return Boolean(own) && (own === letter || (name.split(' ').length > 1 && name.split(' ').slice(0, 2).join(' ') === said.split(' ').slice(0, 2).join(' ')));
  });
}

// What such a record leaves unsaid about the strong qualities: { faults, notes }, each { path, message }
function judge(record, strong, file) {
  const faults = [], notes = [], add = (list, n, message) => list.push({ path: `${file}:${n}`, message }), { options, chosen, accepted } = record;
  const taken = chosen && optionsOf(options, chosen.text);
  if (!chosen?.text) add(faults, record.at, 'compares options and does not say which one is chosen ("Chosen: …")');
  else if (taken.length !== 1) add(faults, chosen.line, `"${chosen.text}" is chosen, and ${taken.length ? 'fits more than one of the options' : 'is none of the options'}`);
  for (const q of strong) {
    if (!options.some(o => names(o.helps, q) || names(o.harms, q))) { add(notes, record.at, `does not say which option helps or harms "${q}"`); continue; }
    if (taken?.length !== 1 || !names(taken[0].harms, q)) continue;
    // The reason stands behind the quality: "Accepted: No sale is lost, because …"
    const reason = accepted.find(a => names(a, q));
    if (!reason || key(reason).replace(key(q), '').trim().split(' ').length < 3) add(faults, chosen.line, `"${chosen.text}" harms "${q}", which this product must be especially good at, and no reason is given ("Accepted: ${q}, because …")`);
  }
  return { faults, notes };
}

module.exports = { STRONG, ofPlan, newComponents, readRecord, optionsOf, judge };
